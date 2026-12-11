# Activate the LocalChat app window so keyboard focus lands on it at startup.
# Chrome/Edge --app windows sometimes open visually but without OS keyboard focus.
Start-Sleep -Milliseconds 2500
$shell = New-Object -ComObject WScript.Shell
for ($i = 0; $i -lt 5; $i++) {
    $ok = $shell.AppActivate("LocalChat")
    if ($ok) { break }
    Start-Sleep -Milliseconds 800
}
