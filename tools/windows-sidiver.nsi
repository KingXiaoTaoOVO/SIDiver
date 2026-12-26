Unicode true
!include "MUI2.nsh"
!include "x64.nsh"

Name "SIDiver"
OutFile "SIDiver-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\SIDiver"
RequestExecutionLevel user
SetCompressor /SOLID zlib
ShowInstDetails show
ShowUninstDetails show

!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SIDiver"
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\SIDiver.exe"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "SimpChinese"

VIProductVersion "${VERSION}.0"
VIFileVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_ENGLISH} "ProductName" "SIDiver"
VIAddVersionKey /LANG=${LANG_ENGLISH} "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileDescription" "SIDiver Desktop Installer"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "CompanyName" "SIDiver"
VIAddVersionKey /LANG=${LANG_ENGLISH} "LegalCopyright" "Apache-2.0"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "SIDiver needs 64-bit Windows."
    Abort
  ${EndIf}
FunctionEnd

Section "SIDiver"
  SetShellVarContext current
  SetRegView 64
  SetOutPath "$INSTDIR"
  File /r "payload\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\SIDiver"
  CreateShortCut "$SMPROGRAMS\SIDiver\SIDiver.lnk" "$INSTDIR\SIDiver.exe" "" "$INSTDIR\icon.ico"
  CreateShortCut "$SMPROGRAMS\SIDiver\Install offline speech.lnk" "$INSTDIR\install-voice.cmd" "" "$INSTDIR\icon.ico"
  CreateShortCut "$SMPROGRAMS\SIDiver\Uninstall.lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "SIDiver"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  Delete "$SMPROGRAMS\SIDiver\SIDiver.lnk"
  Delete "$SMPROGRAMS\SIDiver\Install offline speech.lnk"
  Delete "$SMPROGRAMS\SIDiver\Uninstall.lnk"
  RMDir "$SMPROGRAMS\SIDiver"
  DeleteRegKey HKCU "${UNKEY}"
  !include "uninstall-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd