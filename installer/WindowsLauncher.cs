using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

internal static class WindowsLauncher
{
    [STAThread]
    private static int Main()
    {
        string appDirectory = AppDomain.CurrentDomain.BaseDirectory;
        string node = Path.Combine(appDirectory, "runtime", "node.exe");
        string launcher = Path.Combine(appDirectory, "launcher.js");
        string logPath = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "FinanceTrackerSG", "launcher.log");

        try
        {
            ProcessStartInfo start = new ProcessStartInfo
            {
                FileName = node,
                Arguments = "\"" + launcher + "\"",
                WorkingDirectory = appDirectory,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            using (Process process = Process.Start(start))
            {
                if (process == null) throw new InvalidOperationException("The launcher could not start.");
                process.WaitForExit();
                if (process.ExitCode != 0)
                    throw new InvalidOperationException("Please check the log at:\n" + logPath);
            }
            return 0;
        }
        catch (Exception error)
        {
            MessageBox.Show("Finance Tracker could not start.\n\n" + error.Message,
                "Finance Tracker", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
