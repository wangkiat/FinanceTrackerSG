#ifndef NodeDir
  #error NodeDir must point to an extracted official Node.js Windows distribution.
#endif
#ifndef OutputDir
  #error OutputDir must be specified.
#endif
#ifndef LauncherDir
  #error LauncherDir must contain the compiled launcher and icon.
#endif

[Setup]
AppId={{2BCE6F35-99EF-4EC3-BD90-D8E90A6A107B}
AppName=Finance Tracker SG
AppVersion=1.0.1
AppPublisher=Finance Tracker SG
DefaultDirName={localappdata}\Programs\FinanceTrackerSG
DefaultGroupName=Finance Tracker SG
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename=FinanceTrackerSG-Setup
SetupIconFile={#LauncherDir}\FinanceTrackerSG.ico
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
UninstallDisplayName=Finance Tracker SG
UninstallDisplayIcon={app}\FinanceTrackerSG.exe

[Files]
Source: "..\finance-dashboard.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\finance-server.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "launcher.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#LauncherDir}\FinanceTrackerSG.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\styles\*"; DestDir: "{app}\styles"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\themes\*"; DestDir: "{app}\themes"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#NodeDir}\node.exe"; DestDir: "{app}\runtime"; Flags: ignoreversion
Source: "{#NodeDir}\LICENSE"; DestDir: "{app}\runtime"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\Finance Tracker SG"; Filename: "{app}\FinanceTrackerSG.exe"; WorkingDir: "{app}"
Name: "{autodesktop}\Finance Tracker SG"; Filename: "{app}\FinanceTrackerSG.exe"; WorkingDir: "{app}"

[Run]
Filename: "{app}\FinanceTrackerSG.exe"; Description: "Open Finance Tracker SG"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{app}\runtime\node.exe"; Parameters: """{app}\launcher.js"" --stop"; Flags: runhidden waituntilterminated; RunOnceId: "StopFinanceTracker"

[InstallDelete]
Type: files; Name: "{app}\launch.vbs"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
  NodePath: String;
  LauncherPath: String;
begin
  Result := '';
  NodePath := ExpandConstant('{app}\runtime\node.exe');
  LauncherPath := ExpandConstant('{app}\launcher.js');
  if FileExists(NodePath) and FileExists(LauncherPath) then
    if not Exec(NodePath, '"' + LauncherPath + '" --stop', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
      Result := 'Could not stop the running Finance Tracker. Please try again.'
    else if ResultCode <> 0 then
      Result := 'Could not stop the running Finance Tracker. Check launcher.log in your local FinanceTrackerSG data folder.';
end;
