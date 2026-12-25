' Lance quick sans fenetre sous Windows, par exemple a l'ouverture de session :
' un .vbs du dossier Demarrage (shell:startup) qui appelle celui-ci par wscript.
' Le navigateur ne s'ouvre pas. "Relancer" marche (cf. run.ts) ; "Quitter", dans
' la page, l'arrete. Journal : %LOCALAPPDATA%\outerpedia-quick\quick.log, remis a
' zero a chaque lancement.
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = fso.GetParentFolderName(fso.GetParentFolderName(here))
logs = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\outerpedia-quick"
If Not fso.FolderExists(logs) Then fso.CreateFolder logs
shell.Run "cmd.exe /c node node_modules\tsx\dist\cli.mjs scripts\quick\run.ts --no-open > """ & logs & "\quick.log"" 2>&1", 0, False
