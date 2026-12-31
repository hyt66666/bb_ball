; 装之前、卸之前，把开着的都关掉。按名字关：以前「双击就能用」的那种包是从临时文件夹里跑的，
; 它要是还开着，新装的一打开就让位给它了。
!macro customCheckAppRunning
  nsExec::Exec `"$CmdPath" /C taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /FI "USERNAME eq %USERNAME%"`
  Pop $0
  Sleep 800
!macroend

; 卸载时把「开机自己启动」也清掉。装新版的时候会先悄悄卸一次旧的（带 /KEEP_APP_DATA），那次要留着。
!macro customUnInstall
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/KEEP_APP_DATA" $R1
  ${if} ${Errors}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "BB Ball"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "BB Ball"
  ${endIf}
  ClearErrors
!macroend
