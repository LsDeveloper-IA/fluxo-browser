; Registra o Fluxo como navegador no Windows (aparece em
; Configurações > Aplicativos > Aplicativos padrão). Instalação por usuário,
; então tudo fica em HKCU. A troca do navegador padrão é confirmada pelo
; próprio usuário no Windows.
!macro customInstall
  StrCpy $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  StrCpy $1 "Software\Clients\StartMenuInternet\Fluxo"

  WriteRegStr HKCU "Software\Classes\FluxoURL" "" "Fluxo URL"
  WriteRegStr HKCU "Software\Classes\FluxoURL" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\FluxoURL\DefaultIcon" "" "$0,0"
  WriteRegStr HKCU "Software\Classes\FluxoURL\shell\open\command" "" '"$0" "%1"'

  WriteRegStr HKCU "$1" "" "Fluxo"
  WriteRegStr HKCU "$1\DefaultIcon" "" "$0,0"
  WriteRegStr HKCU "$1\shell\open\command" "" '"$0"'
  WriteRegStr HKCU "$1\Capabilities" "ApplicationName" "Fluxo"
  WriteRegStr HKCU "$1\Capabilities" "ApplicationDescription" "Navegador focado em fluidez, com Spaces e split view."
  WriteRegStr HKCU "$1\Capabilities" "ApplicationIcon" "$0,0"
  WriteRegStr HKCU "$1\Capabilities\URLAssociations" "http" "FluxoURL"
  WriteRegStr HKCU "$1\Capabilities\URLAssociations" "https" "FluxoURL"
  WriteRegStr HKCU "$1\Capabilities\StartMenu" "StartMenuInternet" "Fluxo"
  WriteRegStr HKCU "Software\RegisteredApplications" "Fluxo" "$1\Capabilities"
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\RegisteredApplications" "Fluxo"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Fluxo"
  DeleteRegKey HKCU "Software\Classes\FluxoURL"
!macroend
