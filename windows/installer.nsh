; 装之前、卸之前，把开着的都关掉。按名字关：以前「双击就能用」的那种包是从临时文件夹里跑的，
; 它要是还开着，新装的一打开就让位给它了。
!macro customCheckAppRunning
  nsExec::Exec `"$CmdPath" /C taskkill /F /IM "${APP_EXECUTABLE_FILENAME}" /FI "USERNAME eq %USERNAME%"`
  Pop $0
  Sleep 800
!macroend
