; Bản cài appvp cho Windows 10/11 (64-bit). Cài cho riêng người dùng, không cần quyền quản trị.
; Dựng: makensis -INPUTCHARSET UTF8 -DVERSION=1.0.0 -DKICHCO=<dung lượng, KB> cai-dat.nsi
Unicode true
!include MUI2.nsh
!include x64.nsh
!include WinVer.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!define APP "appvp"
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}"
Name "appvp"
OutFile "ra\appvp-cai-dat.exe"
InstallDir "$LOCALAPPDATA\Programs\appvp"
InstallDirRegKey HKCU "Software\${APP}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
ManifestDPIAware true
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1066 "ProductName" "appvp"
VIAddVersionKey /LANG=1066 "FileDescription" "Bản cài appvp"
VIAddVersionKey /LANG=1066 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1066 "LegalCopyright" "Xem GIAY-PHEP.md"
!define MUI_ICON "icons\appvp.ico"
!define MUI_UNICON "icons\appvp.ico"
!define MUI_ABORTWARNING
!define MUI_DIRECTORYPAGE_VERIFYONLEAVE
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE ThuMuc
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\appvp.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Vietnamese"

; Luôn cài vào thư mục riêng tên appvp, để lúc gỡ không đụng file khác
Function ThuMuc
  ${GetFileName} "$INSTDIR" $0
  ${If} $0 != "appvp"
    StrCpy $INSTDIR "$INSTDIR\appvp"
  ${EndIf}
FunctionEnd

!macro DANGCHAY UN
Function ${UN}DangChay
  thu:
  IfFileExists "$INSTDIR\appvp.exe" 0 xong
  ClearErrors
  FileOpen $0 "$INSTDIR\appvp.exe" a
  IfErrors 0 dong
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "appvp đang chạy. Hãy lưu lại việc đang làm, đóng appvp rồi bấm Thử lại." /SD IDCANCEL IDRETRY thu
    Abort
  dong:
  FileClose $0
  xong:
FunctionEnd
!macroend
!insertmacro DANGCHAY ""
!insertmacro DANGCHAY "un."

!macro XOAFILE
  Delete "$INSTDIR\GIAY-PHEP.md"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\vk_swiftshader_icd.json"
  Delete "$INSTDIR\LICENSE.electron.txt"
  Delete "$INSTDIR\LICENSES.chromium.html"
  Delete "$INSTDIR\appvp.exe"
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "appvp cần Windows 64-bit."
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "appvp cần Windows 10 trở lên."
    Abort
  ${EndIf}
FunctionEnd

!macro LOAI EXT TEN ICON
  WriteRegStr HKCU "Software\Classes\appvp.${EXT}" "" "${TEN}"
  WriteRegStr HKCU "Software\Classes\appvp.${EXT}\DefaultIcon" "" "$INSTDIR\resources\icons\${ICON}.ico"
  WriteRegStr HKCU "Software\Classes\appvp.${EXT}\shell\open\command" "" '"$INSTDIR\appvp.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\.${EXT}\OpenWithProgids" "appvp.${EXT}" ""
  WriteRegStr HKCU "Software\${APP}\Capabilities\FileAssociations" ".${EXT}" "appvp.${EXT}"
!macroend
!macro BOLOAI EXT
  DeleteRegKey HKCU "Software\Classes\appvp.${EXT}"
  DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "appvp.${EXT}"
!macroend

Section "appvp (bắt buộc)" CHINH
  SectionIn RO
  Call DangChay
  !insertmacro XOAFILE
  SetOutPath "$INSTDIR"
  File /r "ra\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Gỡ appvp.exe"
  WriteRegStr HKCU "Software\${APP}" "InstallDir" "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\appvp"
  CreateShortCut "$SMPROGRAMS\appvp\appvp.lnk" "$INSTDIR\appvp.exe"
  CreateShortCut "$SMPROGRAMS\appvp\appvp Văn bản.lnk" "$INSTDIR\appvp.exe" "--app=documents" "$INSTDIR\resources\icons\documents.ico"
  CreateShortCut "$SMPROGRAMS\appvp\appvp Bảng tính.lnk" "$INSTDIR\appvp.exe" "--app=spreadsheet" "$INSTDIR\resources\icons\spreadsheet.ico"
  CreateShortCut "$SMPROGRAMS\appvp\appvp Trình chiếu.lnk" "$INSTDIR\appvp.exe" "--app=presentation" "$INSTDIR\resources\icons\presentation.ico"
  CreateShortCut "$SMPROGRAMS\appvp\appvp PDF.lnk" "$INSTDIR\appvp.exe" "--app=pdf-studio" "$INSTDIR\resources\icons\pdf-studio.ico"
  WriteRegStr HKCU "${REG}" "DisplayName" "appvp"
  WriteRegStr HKCU "${REG}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\resources\icons\appvp.ico"
  WriteRegStr HKCU "${REG}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Gỡ appvp.exe"'
  WriteRegDWORD HKCU "${REG}" "EstimatedSize" ${KICHCO}
  WriteRegDWORD HKCU "${REG}" "NoModify" 1
  WriteRegDWORD HKCU "${REG}" "NoRepair" 1
SectionEnd

Section "Có trong danh sách Mở bằng (Word, Excel, PowerPoint, PDF, CSV)" LOAIFILE
  !insertmacro LOAI "docx" "Tài liệu Word" "documents"
  !insertmacro LOAI "xlsx" "Bảng tính Excel" "spreadsheet"
  !insertmacro LOAI "csv" "Bảng dữ liệu CSV" "spreadsheet"
  !insertmacro LOAI "pptx" "Bài trình chiếu PowerPoint" "presentation"
  !insertmacro LOAI "pdf" "Tài liệu PDF" "pdf-studio"
  WriteRegStr HKCU "Software\${APP}\Capabilities" "ApplicationName" "appvp"
  WriteRegStr HKCU "Software\${APP}\Capabilities" "ApplicationDescription" "Bộ ứng dụng văn phòng và PDF"
  WriteRegStr HKCU "Software\RegisteredApplications" "appvp" "Software\${APP}\Capabilities"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Biểu tượng ngoài màn hình" MANHINH
  CreateShortCut "$DESKTOP\appvp.lnk" "$INSTDIR\appvp.exe"
SectionEnd

Section "Uninstall"
  Call un.DangChay
  !insertmacro XOAFILE
  Delete "$INSTDIR\Gỡ appvp.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\appvp\appvp.lnk"
  Delete "$SMPROGRAMS\appvp\appvp Văn bản.lnk"
  Delete "$SMPROGRAMS\appvp\appvp Bảng tính.lnk"
  Delete "$SMPROGRAMS\appvp\appvp Trình chiếu.lnk"
  Delete "$SMPROGRAMS\appvp\appvp PDF.lnk"
  RMDir "$SMPROGRAMS\appvp"
  Delete "$DESKTOP\appvp.lnk"
  !insertmacro BOLOAI "docx"
  !insertmacro BOLOAI "xlsx"
  !insertmacro BOLOAI "csv"
  !insertmacro BOLOAI "pptx"
  !insertmacro BOLOAI "pdf"
  DeleteRegValue HKCU "Software\RegisteredApplications" "appvp"
  DeleteRegKey HKCU "Software\${APP}"
  DeleteRegKey HKCU "${REG}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Xóa luôn dữ liệu đã lưu trong appvp (ghi chú, khách hàng, file chưa đưa ra ngoài…)? Xóa rồi không lấy lại được. File Word, Excel, PDF trên ổ đĩa không bị ảnh hưởng." /SD IDNO IDNO giulai
    RMDir /r "$APPDATA\appvp"
  giulai:
SectionEnd
