// Certificat "auto-signé" utilisé UNIQUEMENT par les tests (et outils/essai-complet.js) pour imiter le client League.
// Il est fabriqué À CHAQUE LANCEMENT, en mémoire : aucune clé privée n'est plus versionnée dans le dépôt (audit,
// 29/11/2026 ; avant, une clé de test écrite en dur faisait réagir les détecteurs de secrets).
// Node sait créer une paire de clés mais pas un certificat : on assemble ici le strict nécessaire (format DER,
// norme X.509), sans dépendance. Clé ECDSA P-256 (rapide à créer), pour 127.0.0.1, valable deux jours.
const crypto = require("crypto");

// --- Petit encodeur DER (type, longueur, valeur) -------------------------------------------------
function longueur(n) {
  if (n < 0x80) return Buffer.from([n]);
  const octets = [];
  for (let reste = n; reste > 0; reste = Math.floor(reste / 256)) octets.unshift(reste & 0xff);
  return Buffer.from([0x80 | octets.length, ...octets]);
}
const tlv = (type, valeur) => Buffer.concat([Buffer.from([type]), longueur(valeur.length), valeur]);
const sequence = (...elements) => tlv(0x30, Buffer.concat(elements));
const ensemble = (...elements) => tlv(0x31, Buffer.concat(elements));
const texte = (s) => tlv(0x0c, Buffer.from(s, "utf8"));
const octets = (b) => tlv(0x04, b);
const vrai = () => tlv(0x01, Buffer.from([0xff]));
function entier(b) {
  return tlv(0x02, b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b);
}
function oid(chaine) {
  const [a, b, ...suite] = chaine.split(".").map(Number);
  const sortie = [40 * a + b];
  for (const n of suite) {
    const groupe = [n & 0x7f];
    for (let reste = Math.floor(n / 128); reste > 0; reste = Math.floor(reste / 128)) groupe.unshift(0x80 | (reste & 0x7f));
    sortie.push(...groupe);
  }
  return tlv(0x06, Buffer.from(sortie));
}
function date(d) {
  const deux = (n) => String(n).padStart(2, "0");
  const s = `${deux(d.getUTCFullYear() % 100)}${deux(d.getUTCMonth() + 1)}${deux(d.getUTCDate())}` +
    `${deux(d.getUTCHours())}${deux(d.getUTCMinutes())}${deux(d.getUTCSeconds())}Z`;
  return tlv(0x17, Buffer.from(s, "ascii")); // UTCTime
}

// Numéro de série : 16 octets au hasard, le premier entre 0x01 et 0x7f. Un premier octet nul serait un zéro de tête
// interdit en DER (OpenSSL refuse alors le certificat : « illegal padding », une fois sur 256).
function numeroDeSerie() {
  const octetsSerie = crypto.randomBytes(16);
  octetsSerie[0] = (octetsSerie[0] & 0x7f) | 0x01;
  return octetsSerie;
}

// --- Fabrication -----------------------------------------------------------------------------------
function fabriquerCertificat(maintenant = new Date()) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const signatureEcdsaSha256 = sequence(oid("1.2.840.10045.4.3.2"));
  const nom = sequence(ensemble(sequence(oid("2.5.4.3"), texte("127.0.0.1")))); // CN=127.0.0.1
  const jour = 24 * 3600 * 1000;
  const extensions = tlv(0xa3, sequence(
    // basicConstraints (critique) : CA, comme le certificat d'origine (auto-signé)
    sequence(oid("2.5.29.19"), vrai(), octets(sequence(vrai()))),
    // subjectAltName : adresse IP 127.0.0.1
    sequence(oid("2.5.29.17"), octets(sequence(tlv(0x87, Buffer.from([127, 0, 0, 1]))))),
  ));
  const aSigner = sequence(
    tlv(0xa0, entier(Buffer.from([2]))), // version 3
    entier(numeroDeSerie()),
    signatureEcdsaSha256,
    nom, // émetteur
    sequence(date(new Date(maintenant.getTime() - jour)), date(new Date(maintenant.getTime() + jour))),
    nom, // sujet (auto-signé : le même)
    publicKey.export({ type: "spki", format: "der" }),
    extensions,
  );
  const signature = crypto.sign("sha256", aSigner, privateKey); // ECDSA, déjà au format DER
  const der = sequence(aSigner, signatureEcdsaSha256, tlv(0x03, Buffer.concat([Buffer.from([0]), signature])));
  const lignes = der.toString("base64").match(/.{1,64}/g).join("\n");
  return {
    cert: `-----BEGIN CERTIFICATE-----\n${lignes}\n-----END CERTIFICATE-----\n`,
    key: privateKey.export({ type: "pkcs8", format: "pem" }),
  };
}

module.exports = fabriquerCertificat();
