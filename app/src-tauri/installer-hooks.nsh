; Livery NSIS hooks. The installer is per-user (no admin).
!macro NSIS_HOOK_PREINSTALL
  ; Stop a running copy so files can be replaced.
  IfFileExists "$INSTDIR\Livery.exe" 0 +3
    nsExec::Exec '"$INSTDIR\Livery.exe" --quit'
    Sleep 2000
  nsExec::Exec 'taskkill /IM livery-engine.exe /F'
  nsExec::Exec 'taskkill /IM Livery.exe /F'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Stop Livery (the engine dies with it), then remove its styles from open apps,
  ; restore any shortcuts it patched and remove autostart.
  nsExec::Exec '"$INSTDIR\Livery.exe" --quit'
  Sleep 2000
  nsExec::Exec 'taskkill /IM Livery.exe /F'
  nsExec::Exec 'taskkill /IM livery-engine.exe /F'
  nsExec::Exec '"$INSTDIR\livery-engine.exe" "$INSTDIR\engine\engine.cjs" --uninstall-cleanup'
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Livery"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  MessageBox MB_YESNO|MB_ICONQUESTION "Keep your Livery settings, uploads and wallpaper library?$\r$\n($APPDATA\Livery)" IDYES keep
    RMDir /r "$APPDATA\Livery"
  keep:
!macroend
