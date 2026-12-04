# outils/reparer-electron.ps1
# Contourne le bug de decompression d'Electron avec Node >= 24.16 / 26.1 :
# le zip est bien telecharge, mais extract-zip s'arrete apres le premier fichier.
# Ce script decompresse le zip avec tar (outil de Windows) et ecrit path.txt.
# Il ne touche ni a src/, ni a main.js, ni a test/.
# Le zip (cache ou telechargement) est compare a l'empreinte SHA-256 publiee par Electron
# (node_modules\electron\checksums.json) : un zip abime ou modifie est refuse avant d'etre decompresse.

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent) # racine du projet (le script est dans outils\)

Write-Host "1/7 Verification de ELECTRON_SKIP_BINARY_DOWNLOAD (ignoree depuis Electron 42)" -ForegroundColor Cyan
Write-Host "    variable d'environnement : '$env:ELECTRON_SKIP_BINARY_DOWNLOAD'"
Write-Host "    config npm               : $(npm config get electron_skip_binary_download)"

$version = (Get-Content node_modules\electron\package.json -Raw | ConvertFrom-Json).version
$nomZip  = "electron-v$version-win32-x64.zip"
$empreintes = Get-Content node_modules\electron\checksums.json -Raw | ConvertFrom-Json
$attendue = $empreintes.$nomZip
if (-not $attendue) { throw "Empreinte de $nomZip absente de node_modules\electron\checksums.json" }

Write-Host "2/7 Recherche de $nomZip dans le cache d'Electron" -ForegroundColor Cyan
$zip = Get-ChildItem "$env:LOCALAPPDATA\electron\Cache" -Recurse -Filter $nomZip -ErrorAction SilentlyContinue |
       Select-Object -First 1 -ExpandProperty FullName
if (-not $zip) {
    $zip = Join-Path $env:TEMP $nomZip
    Write-Host "    Pas dans le cache : telechargement depuis GitHub (~100 Mo)..."
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest "https://github.com/electron/electron/releases/download/v$version/$nomZip" -OutFile $zip
}
Write-Host "    zip : $zip"

Write-Host "3/7 Verification de l'empreinte SHA-256 du zip" -ForegroundColor Cyan
$obtenue = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower()
if ($obtenue -ne $attendue.ToLower()) {
    throw "Empreinte inattendue pour $zip (obtenue $obtenue, attendue $attendue) : supprime ce fichier et relance le script."
}
Write-Host "    empreinte conforme"

Write-Host "4/7 Suppression du dossier dist a moitie rempli" -ForegroundColor Cyan
$dist = "node_modules\electron\dist"
if (Test-Path $dist) { Remove-Item -Recurse -Force $dist }
New-Item -ItemType Directory $dist | Out-Null

Write-Host "5/7 Decompression avec tar (outil integre a Windows)" -ForegroundColor Cyan
tar -xf $zip -C $dist
if ($LASTEXITCODE -ne 0) { throw "tar a echoue (code $LASTEXITCODE)" }
if (-not (Test-Path "$dist\electron.exe")) { throw "electron.exe introuvable apres decompression" }

Write-Host "6/7 Ecriture de path.txt (indique a Electron le nom de son executable)" -ForegroundColor Cyan
Set-Content -Path node_modules\electron\path.txt -Value "electron.exe" -NoNewline

Write-Host "7/7 Autorisation du script d'installation d'electron-winstaller (pour npm run build)" -ForegroundColor Cyan
# $ErrorActionPreference = 'Stop' n'arrete pas le script quand un programme externe echoue : chaque code de sortie
# est controle (avant, un "npm test" en echec finissait quand meme par "Termine").
npm install-scripts approve electron-winstaller
if ($LASTEXITCODE -ne 0) { throw "npm install-scripts a echoue (code $LASTEXITCODE)" }
npm rebuild electron-winstaller
if ($LASTEXITCODE -ne 0) { throw "npm rebuild a echoue (code $LASTEXITCODE)" }

Write-Host ""
Write-Host "Verification : version d'Electron puis tests" -ForegroundColor Green
npx electron --version
if ($LASTEXITCODE -ne 0) { throw "Electron ne demarre pas (code $LASTEXITCODE)" }
npm test
if ($LASTEXITCODE -ne 0) { throw "des tests echouent (code $LASTEXITCODE) : regarde les lignes en rouge ci-dessus" }
Write-Host ""
Write-Host "Termine. Lance maintenant : npm start" -ForegroundColor Green
