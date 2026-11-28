import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { resolveDataDir } from '../config/paths.mjs';
import { ensureStudioIcon, ICON_DESIGN_VERSION } from './icon-gen.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

export const STUDIO_APP_NAME = 'PrismDeck';
export const STUDIO_BINARY_NAME = 'PrismDeckStudio.exe';
export const DIST_BINARY_NAME = 'PrismDeck.exe';
export const STUDIO_WINDOW_TITLE = 'PrismDeck';
export const DESKTOP_USER_AGENT_TOKEN = 'PrismDeckDesktop/2.0';
export const SINGLE_INSTANCE_MUTEX = 'Local\\PrismDeckStudioSingleInstance';

export const DEFAULT_WINDOW_STATE = Object.freeze({
  width: 1240,
  height: 840,
  minWidth: 900,
  minHeight: 620,
  maximized: false,
});

// Self-contained C# 5 (.NET Framework 4.x csc.exe) native Windows 11 WebView2 host.
// Zero NuGet / zero external DLLs; includes clean shutdown sync with PrismDeck daemon.
export const NATIVE_HOST_CS_SOURCE = `using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace PrismDeckStudio {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  [StructLayout(LayoutKind.Sequential)]
  public struct COREWEBVIEW2_COLOR { public byte A; public byte R; public byte G; public byte B; }

  [StructLayout(LayoutKind.Sequential)]
  public struct COREWEBVIEW2_PHYSICAL_KEY_STATUS {
    public uint RepeatCount; public uint ScanCode; public int IsExtendedKey;
    public int IsMenuKeyDown; public int WasKeyDown; public int IsKeyReleased;
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("4e8a3389-c9d8-4bd2-b6b5-124fee6cc14d")]
  public interface ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler {
    [PreserveSig] int Invoke(int errorCode, [MarshalAs(UnmanagedType.Interface)] ICoreWebView2Environment createdEnvironment);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("6c4819f3-c9b7-4260-812c-f9dc4243d44c")]
  public interface ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
    [PreserveSig] int Invoke(int errorCode, [MarshalAs(UnmanagedType.Interface)] ICoreWebView2Controller createdController);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("b96d755e-0319-4e92-a296-23436f46a1fc")]
  public interface ICoreWebView2Environment {
    [PreserveSig] int CreateCoreWebView2Controller(IntPtr parentWindow, [MarshalAs(UnmanagedType.Interface)] ICoreWebView2CreateCoreWebView2ControllerCompletedHandler handler);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("4d00c0d1-9434-4eb6-8078-8697a560334f")]
  public interface ICoreWebView2Controller {
    [PreserveSig] int get_IsVisible(out int isVisible);
    [PreserveSig] int put_IsVisible(int isVisible);
    [PreserveSig] int get_Bounds(out RECT bounds);
    [PreserveSig] int put_Bounds(RECT bounds);
    [PreserveSig] int get_ZoomFactor(out double zoomFactor);
    [PreserveSig] int put_ZoomFactor(double zoomFactor);
    [PreserveSig] int add_ZoomFactorChanged(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_ZoomFactorChanged(long token);
    [PreserveSig] int SetBoundsAndZoomFactor(RECT bounds, double zoomFactor);
    [PreserveSig] int MoveFocus(int reason);
    [PreserveSig] int add_MoveFocusRequested(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_MoveFocusRequested(long token);
    [PreserveSig] int add_GotFocus(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_GotFocus(long token);
    [PreserveSig] int add_LostFocus(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_LostFocus(long token);
    [PreserveSig] int add_AcceleratorKeyPressed([MarshalAs(UnmanagedType.Interface)] ICoreWebView2AcceleratorKeyPressedEventHandler eventHandler, out long token);
    [PreserveSig] int remove_AcceleratorKeyPressed(long token);
    [PreserveSig] int get_ParentWindow(out IntPtr parentWindow);
    [PreserveSig] int put_ParentWindow(IntPtr parentWindow);
    [PreserveSig] int NotifyParentWindowPositionChanged();
    [PreserveSig] int Close();
    [PreserveSig] int get_CoreWebView2([MarshalAs(UnmanagedType.Interface)] out ICoreWebView2 coreWebView2);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("c979903e-d4ca-4228-92eb-47ee3fa96eab")]
  public interface ICoreWebView2Controller2 {
    [PreserveSig] int get_IsVisible(out int isVisible);
    [PreserveSig] int put_IsVisible(int isVisible);
    [PreserveSig] int get_Bounds(out RECT bounds);
    [PreserveSig] int put_Bounds(RECT bounds);
    [PreserveSig] int get_ZoomFactor(out double zoomFactor);
    [PreserveSig] int put_ZoomFactor(double zoomFactor);
    [PreserveSig] int add_ZoomFactorChanged(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_ZoomFactorChanged(long token);
    [PreserveSig] int SetBoundsAndZoomFactor(RECT bounds, double zoomFactor);
    [PreserveSig] int MoveFocus(int reason);
    [PreserveSig] int add_MoveFocusRequested(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_MoveFocusRequested(long token);
    [PreserveSig] int add_GotFocus(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_GotFocus(long token);
    [PreserveSig] int add_LostFocus(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_LostFocus(long token);
    [PreserveSig] int add_AcceleratorKeyPressed(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_AcceleratorKeyPressed(long token);
    [PreserveSig] int get_ParentWindow(out IntPtr parentWindow);
    [PreserveSig] int put_ParentWindow(IntPtr parentWindow);
    [PreserveSig] int NotifyParentWindowPositionChanged();
    [PreserveSig] int Close();
    [PreserveSig] int get_CoreWebView2(out IntPtr coreWebView2);
    [PreserveSig] int get_DefaultBackgroundColor(out COREWEBVIEW2_COLOR backgroundColor);
    [PreserveSig] int put_DefaultBackgroundColor(COREWEBVIEW2_COLOR backgroundColor);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("e562e4f0-d7fa-43ac-8d71-c05150499f00")]
  public interface ICoreWebView2Settings {
    [PreserveSig] int get_IsScriptEnabled(out int isScriptEnabled);
    [PreserveSig] int put_IsScriptEnabled(int isScriptEnabled);
    [PreserveSig] int get_IsWebMessageEnabled(out int isWebMessageEnabled);
    [PreserveSig] int put_IsWebMessageEnabled(int isWebMessageEnabled);
    [PreserveSig] int get_AreDefaultScriptDialogsEnabled(out int areDefaultScriptDialogsEnabled);
    [PreserveSig] int put_AreDefaultScriptDialogsEnabled(int areDefaultScriptDialogsEnabled);
    [PreserveSig] int get_IsStatusBarEnabled(out int isStatusBarEnabled);
    [PreserveSig] int put_IsStatusBarEnabled(int isStatusBarEnabled);
    [PreserveSig] int get_AreDevToolsEnabled(out int areDevToolsEnabled);
    [PreserveSig] int put_AreDevToolsEnabled(int areDevToolsEnabled);
    [PreserveSig] int get_AreDefaultContextMenusEnabled(out int enabled);
    [PreserveSig] int put_AreDefaultContextMenusEnabled(int enabled);
    [PreserveSig] int get_AreHostObjectsAllowed(out int allowed);
    [PreserveSig] int put_AreHostObjectsAllowed(int allowed);
    [PreserveSig] int get_IsZoomControlEnabled(out int enabled);
    [PreserveSig] int put_IsZoomControlEnabled(int enabled);
    [PreserveSig] int get_IsBuiltInErrorPageEnabled(out int enabled);
    [PreserveSig] int put_IsBuiltInErrorPageEnabled(int enabled);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("ee9a0f68-f46c-4e32-ac23-ef8cac224d2a")]
  public interface ICoreWebView2Settings2 {
    [PreserveSig] int get_IsScriptEnabled(out int isScriptEnabled);
    [PreserveSig] int put_IsScriptEnabled(int isScriptEnabled);
    [PreserveSig] int get_IsWebMessageEnabled(out int isWebMessageEnabled);
    [PreserveSig] int put_IsWebMessageEnabled(int isWebMessageEnabled);
    [PreserveSig] int get_AreDefaultScriptDialogsEnabled(out int areDefaultScriptDialogsEnabled);
    [PreserveSig] int put_AreDefaultScriptDialogsEnabled(int areDefaultScriptDialogsEnabled);
    [PreserveSig] int get_IsStatusBarEnabled(out int isStatusBarEnabled);
    [PreserveSig] int put_IsStatusBarEnabled(int isStatusBarEnabled);
    [PreserveSig] int get_AreDevToolsEnabled(out int areDevToolsEnabled);
    [PreserveSig] int put_AreDevToolsEnabled(int areDevToolsEnabled);
    [PreserveSig] int get_AreDefaultContextMenusEnabled(out int enabled);
    [PreserveSig] int put_AreDefaultContextMenusEnabled(int enabled);
    [PreserveSig] int get_AreHostObjectsAllowed(out int allowed);
    [PreserveSig] int put_AreHostObjectsAllowed(int allowed);
    [PreserveSig] int get_IsZoomControlEnabled(out int enabled);
    [PreserveSig] int put_IsZoomControlEnabled(int enabled);
    [PreserveSig] int get_IsBuiltInErrorPageEnabled(out int enabled);
    [PreserveSig] int put_IsBuiltInErrorPageEnabled(int enabled);
    [PreserveSig] int get_UserAgent([MarshalAs(UnmanagedType.LPWStr)] out string userAgent);
    [PreserveSig] int put_UserAgent([MarshalAs(UnmanagedType.LPWStr)] string userAgent);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("5b495469-e119-438a-9b18-7604f25f2e49")]
  public interface ICoreWebView2NavigationStartingEventArgs {
    [PreserveSig] int get_Uri([MarshalAs(UnmanagedType.LPWStr)] out string uri);
    [PreserveSig] int get_IsUserInitiated(out int isUserInitiated);
    [PreserveSig] int get_IsRedirected(out int isRedirected);
    [PreserveSig] int get_RequestHeaders(out IntPtr requestHeaders);
    [PreserveSig] int get_Cancel(out int cancel);
    [PreserveSig] int put_Cancel(int cancel);
    [PreserveSig] int get_NavigationId(out ulong navigationId);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("9adbe429-f36d-432b-9ddc-f8881fbd76e3")]
  public interface ICoreWebView2NavigationStartingEventHandler {
    [PreserveSig] int Invoke([MarshalAs(UnmanagedType.Interface)] ICoreWebView2 sender, [MarshalAs(UnmanagedType.Interface)] ICoreWebView2NavigationStartingEventArgs args);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("30d68b7d-20d9-4752-a9ca-ec8448fbb5c1")]
  public interface ICoreWebView2NavigationCompletedEventArgs {
    [PreserveSig] int get_IsSuccess(out int isSuccess);
    [PreserveSig] int get_WebErrorStatus(out int webErrorStatus);
    [PreserveSig] int get_NavigationId(out ulong navigationId);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("d33a35bf-1c49-4f98-93ab-006e0533fe1c")]
  public interface ICoreWebView2NavigationCompletedEventHandler {
    [PreserveSig] int Invoke([MarshalAs(UnmanagedType.Interface)] ICoreWebView2 sender, [MarshalAs(UnmanagedType.Interface)] ICoreWebView2NavigationCompletedEventArgs args);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("34acb11c-fc37-4418-9132-f9c21d1eafb9")]
  public interface ICoreWebView2NewWindowRequestedEventArgs {
    [PreserveSig] int get_Uri([MarshalAs(UnmanagedType.LPWStr)] out string uri);
    [PreserveSig] int put_NewWindow([MarshalAs(UnmanagedType.Interface)] ICoreWebView2 newWindow);
    [PreserveSig] int get_NewWindow([MarshalAs(UnmanagedType.Interface)] out ICoreWebView2 newWindow);
    [PreserveSig] int put_Handled(int handled);
    [PreserveSig] int get_Handled(out int handled);
    [PreserveSig] int get_IsUserInitiated(out int isUserInitiated);
    [PreserveSig] int GetDeferral(out IntPtr deferral);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("d4c185fe-c81c-4989-97af-2d3fa7ab5651")]
  public interface ICoreWebView2NewWindowRequestedEventHandler {
    [PreserveSig] int Invoke([MarshalAs(UnmanagedType.Interface)] ICoreWebView2 sender, [MarshalAs(UnmanagedType.Interface)] ICoreWebView2NewWindowRequestedEventArgs args);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("9f760f8a-fb79-42be-9990-7b56900fa9c7")]
  public interface ICoreWebView2AcceleratorKeyPressedEventArgs {
    [PreserveSig] int get_KeyEventKind(out int keyEventKind);
    [PreserveSig] int get_VirtualKey(out uint virtualKey);
    [PreserveSig] int get_KeyEventLParam(out int lParam);
    [PreserveSig] int get_PhysicalKeyStatus(out COREWEBVIEW2_PHYSICAL_KEY_STATUS physicalKeyStatus);
    [PreserveSig] int get_Handled(out int handled);
    [PreserveSig] int put_Handled(int handled);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("b29c7e28-fa79-41a8-8e44-65811c76dcb2")]
  public interface ICoreWebView2AcceleratorKeyPressedEventHandler {
    [PreserveSig] int Invoke([MarshalAs(UnmanagedType.Interface)] ICoreWebView2Controller sender, [MarshalAs(UnmanagedType.Interface)] ICoreWebView2AcceleratorKeyPressedEventArgs args);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("0f99a40c-e962-4207-9e92-e3d542eff849")]
  public interface ICoreWebView2WebMessageReceivedEventArgs {
    [PreserveSig] int get_Source([MarshalAs(UnmanagedType.LPWStr)] out string source);
    [PreserveSig] int get_WebMessageAsJson([MarshalAs(UnmanagedType.LPWStr)] out string webMessageAsJson);
    [PreserveSig] int TryGetWebMessageAsString([MarshalAs(UnmanagedType.LPWStr)] out string webMessageAsString);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("57213f19-00e6-49fa-8e07-898ea01ecbd2")]
  public interface ICoreWebView2WebMessageReceivedEventHandler {
    [PreserveSig] int Invoke([MarshalAs(UnmanagedType.Interface)] ICoreWebView2 sender, [MarshalAs(UnmanagedType.Interface)] ICoreWebView2WebMessageReceivedEventArgs args);
  }

  [ComImport, ComVisible(true), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("76eceacb-0462-4d94-ac83-423a6793775e")]
  public interface ICoreWebView2 {
    [PreserveSig] int get_Settings([MarshalAs(UnmanagedType.Interface)] out ICoreWebView2Settings settings);
    [PreserveSig] int get_Source([MarshalAs(UnmanagedType.LPWStr)] out string uri);
    [PreserveSig] int Navigate([MarshalAs(UnmanagedType.LPWStr)] string uri);
    [PreserveSig] int NavigateToString([MarshalAs(UnmanagedType.LPWStr)] string htmlContent);
    [PreserveSig] int add_NavigationStarting([MarshalAs(UnmanagedType.Interface)] ICoreWebView2NavigationStartingEventHandler eventHandler, out long token);
    [PreserveSig] int remove_NavigationStarting(long token);
    [PreserveSig] int add_ContentLoading(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_ContentLoading(long token);
    [PreserveSig] int add_SourceChanged(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_SourceChanged(long token);
    [PreserveSig] int add_HistoryChanged(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_HistoryChanged(long token);
    [PreserveSig] int add_NavigationCompleted([MarshalAs(UnmanagedType.Interface)] ICoreWebView2NavigationCompletedEventHandler eventHandler, out long token);
    [PreserveSig] int remove_NavigationCompleted(long token);
    [PreserveSig] int add_FrameNavigationStarting(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_FrameNavigationStarting(long token);
    [PreserveSig] int add_FrameNavigationCompleted(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_FrameNavigationCompleted(long token);
    [PreserveSig] int add_ScriptDialogOpening(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_ScriptDialogOpening(long token);
    [PreserveSig] int add_PermissionRequested(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_PermissionRequested(long token);
    [PreserveSig] int add_ProcessFailed(IntPtr eventHandler, out long token);
    [PreserveSig] int remove_ProcessFailed(long token);
    [PreserveSig] int AddScriptToExecuteOnDocumentCreated([MarshalAs(UnmanagedType.LPWStr)] string javaScript, IntPtr handler);
    [PreserveSig] int RemoveScriptToExecuteOnDocumentCreated([MarshalAs(UnmanagedType.LPWStr)] string id);
    [PreserveSig] int ExecuteScript([MarshalAs(UnmanagedType.LPWStr)] string javaScript, IntPtr handler);
    [PreserveSig] int CapturePreview(int imageFormat, IntPtr imageStream, IntPtr handler);
    [PreserveSig] int Reload();
    [PreserveSig] int PostWebMessageAsJson([MarshalAs(UnmanagedType.LPWStr)] string webMessageAsJson);
    [PreserveSig] int PostWebMessageAsString([MarshalAs(UnmanagedType.LPWStr)] string webMessageAsString);
    [PreserveSig] int add_WebMessageReceived([MarshalAs(UnmanagedType.Interface)] ICoreWebView2WebMessageReceivedEventHandler eventHandler, out long token);
    [PreserveSig] int remove_WebMessageReceived(long token);
    [PreserveSig] int CallDevToolsProtocolMethod([MarshalAs(UnmanagedType.LPWStr)] string methodName, [MarshalAs(UnmanagedType.LPWStr)] string parametersAsJson, IntPtr handler);
    [PreserveSig] int get_BrowserProcessId(out uint value);
    [PreserveSig] int get_CanGoBack(out int canGoBack);
    [PreserveSig] int get_CanGoForward(out int canGoForward);
    [PreserveSig] int GoBack();
    [PreserveSig] int GoForward();
    [PreserveSig] int GetDevToolsProtocolEventReceiver([MarshalAs(UnmanagedType.LPWStr)] string eventName, out IntPtr receiver);
    [PreserveSig] int Stop();
    [PreserveSig] int add_NewWindowRequested([MarshalAs(UnmanagedType.Interface)] ICoreWebView2NewWindowRequestedEventHandler eventHandler, out long token);
    [PreserveSig] int remove_NewWindowRequested(long token);
  }

  internal static class NativeWin32 {
    public const string WINDOW_PROP_NAME = "PrismDeckStudioWindow";
    public const string APP_USER_MODEL_ID = "PrismDeck.DesktopStudio";
    public const int DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1 = 19;
    public const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    public const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    public const int DWMWA_CAPTION_COLOR = 35;
    public const int DWMWCP_ROUND = 2;
    public const int SW_RESTORE = 9;
    public const int SW_SHOW = 5;
    public const uint LOAD_WITH_ALTERED_SEARCH_PATH = 0x00000008;
    public const uint IMAGE_ICON = 1;
    public const uint LR_LOADFROMFILE = 0x00000010;
    public const uint WM_SETICON = 0x0080;
    public const uint VK_F5 = 0x74;
    public const uint VK_F11 = 0x7A;
    public const uint VK_ESCAPE = 0x1B;
    public static readonly IntPtr HWND_BROADCAST = new IntPtr(0xFFFF);
    public static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new IntPtr(-4);

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [UnmanagedFunctionPointer(CallingConvention.StdCall, CharSet = CharSet.Unicode)]
    public delegate int CreateWebViewEnvironmentWithOptionsInternalDelegate(
      [MarshalAs(UnmanagedType.I1)] bool checkRunningInstanceOnly,
      int runtimeType,
      [MarshalAs(UnmanagedType.LPWStr)] string userDataFolder,
      IntPtr environmentOptions,
      [MarshalAs(UnmanagedType.Interface)] ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler handler);

    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int dwAttribute, ref int pvAttribute, int cbAttribute);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string AppID);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr LoadLibraryEx(string lpFileName, IntPtr hFile, uint dwFlags);
    [DllImport("kernel32.dll", CharSet = CharSet.Ansi, SetLastError = true)] public static extern IntPtr GetProcAddress(IntPtr hModule, string procName);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern uint RegisterWindowMessage(string lpString);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool SetProp(IntPtr hWnd, string lpString, IntPtr hData);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr GetProp(IntPtr hWnd, string lpString);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr RemoveProp(IntPtr hWnd, string lpString);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr LoadImage(IntPtr hInst, string name, uint type, int cx, int cy, uint fuLoad);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

    public static void ApplyTitlebarTheme(IntPtr hwnd, bool isDark) {
      if (hwnd == IntPtr.Zero) return;
      try {
        int dark = isDark ? 1 : 0;
        if (DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int)) != 0)
          DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1, ref dark, sizeof(int));
        int captionColor = isDark ? 0x00140B07 : 0x00FBF6F3;
        DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR, ref captionColor, sizeof(int));
        int corner = DWMWCP_ROUND;
        DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref corner, sizeof(int));
      } catch { }
    }
  }

  internal sealed class WindowStateData {
    public bool HasPosition; public int X; public int Y; public int Width = 1240; public int Height = 840; public bool Maximized;
    public static WindowStateData Load(string path) {
      WindowStateData d = new WindowStateData();
      if (string.IsNullOrEmpty(path) || !File.Exists(path)) return d;
      try {
        string t = File.ReadAllText(path, Encoding.UTF8);
        Match mx = Regex.Match(t, "\\"x\\"\\\\s*:\\\\s*(-?\\\\d+)");
        Match my = Regex.Match(t, "\\"y\\"\\\\s*:\\\\s*(-?\\\\d+)");
        Match mw = Regex.Match(t, "\\"width\\"\\\\s*:\\\\s*(\\\\d+)");
        Match mh = Regex.Match(t, "\\"height\\"\\\\s*:\\\\s*(\\\\d+)");
        Match mm = Regex.Match(t, "\\"maximized\\"\\\\s*:\\\\s*(true|false)");
        if (mw.Success) d.Width = Math.Max(900, Math.Min(4096, int.Parse(mw.Groups[1].Value, CultureInfo.InvariantCulture)));
        if (mh.Success) d.Height = Math.Max(620, Math.Min(2560, int.Parse(mh.Groups[1].Value, CultureInfo.InvariantCulture)));
        if (mm.Success) d.Maximized = string.Equals(mm.Groups[1].Value, "true", StringComparison.OrdinalIgnoreCase);
        if (mx.Success && my.Success) {
          d.X = int.Parse(mx.Groups[1].Value, CultureInfo.InvariantCulture);
          d.Y = int.Parse(my.Groups[1].Value, CultureInfo.InvariantCulture);
          d.HasPosition = true;
        }
      } catch { }
      return d;
    }
    public void Save(string path) {
      if (string.IsNullOrEmpty(path)) return;
      try {
        string dir = Path.GetDirectoryName(path);
        if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
        string json = string.Format(CultureInfo.InvariantCulture, "{{\\n  \\"x\\": {0},\\n  \\"y\\": {1},\\n  \\"width\\": {2},\\n  \\"height\\": {3},\\n  \\"maximized\\": {4}\\n}}\\n", X, Y, Math.Max(900, Width), Math.Max(620, Height), Maximized ? "true" : "false");
        File.WriteAllText(path, json, new UTF8Encoding(false));
      } catch { }
    }
  }

  internal sealed class StudioOptions {
    public string Url = "http://127.0.0.1:19430/?desktop=1";
    public bool UrlExplicit = false;
    public string UserDataDir = "";
    public string StatePath = "";
    public string PidPath = "";
    public string IconPath = "";
    public string DataDir = "";
    public string WebView2DllPath = "";
    public string MutexName = "Local\\\\PrismDeckStudioSingleInstance";
    public string Title = "PrismDeck";
    public bool DevTools = false;
    public bool SelfTest = false;
    public string SelfTestOut = "";
    public int SelfTestTimeoutMs = 12000;
  }

  public sealed class StudioForm : Form {
    private readonly StudioOptions _opts;
    private readonly uint _focusMessageId;
    private readonly Uri _baseUri;
    private readonly List<object> _comHandlers = new List<object>();
    private ICoreWebView2Environment _env;
    private ICoreWebView2Controller _controller;
    private ICoreWebView2 _webview;
    private IntPtr _webViewDllModule = IntPtr.Zero;
    private bool _isFullscreen = false;
    private bool _isLightTheme = false;
    private FormBorderStyle _preFsBorderStyle = FormBorderStyle.Sizable;
    private FormWindowState _preFsWindowState = FormWindowState.Normal;
    private Rectangle _preFsBounds;
    private System.Windows.Forms.Timer _selfTestTimer;
    private bool _selfTestCompleted = false;
    private string _resolvedUserAgent = "";
    private bool _darkBgVerified = false;
    private string _navigatedSource = "";
    private NotifyIcon _trayIcon;
    private bool _forceExit = false;

    public int SelfTestExitCode { get; private set; }

    internal StudioForm(StudioOptions opts, uint focusMessageId) {
      _opts = opts;
      _focusMessageId = focusMessageId;
      Uri parsed;
      _baseUri = Uri.TryCreate(opts.Url, UriKind.Absolute, out parsed) ? parsed : new Uri("http://127.0.0.1:19430/?desktop=1");
      SelfTestExitCode = 1;
      Text = opts.Title;
      BackColor = Color.FromArgb(7, 11, 20);
      ForeColor = Color.FromArgb(237, 244, 255);
      MinimumSize = new Size(900, 620);
      KeyPreview = true;

      WindowStateData state = WindowStateData.Load(opts.StatePath);
      Size = new Size(state.Width, state.Height);
      if (opts.SelfTest) {
        StartPosition = FormStartPosition.Manual;
        Location = new Point(-32000, -32000);
        ShowInTaskbar = false;
        Opacity = 0.0;
      } else if (state.HasPosition) {
        StartPosition = FormStartPosition.Manual;
        Location = new Point(state.X, state.Y);
      } else {
        StartPosition = FormStartPosition.CenterScreen;
      }
      if (!opts.SelfTest && state.Maximized) WindowState = FormWindowState.Maximized;

      try {
        Icon extracted = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        if (extracted != null) Icon = extracted;
      } catch { }

      Resize += delegate { SyncWebViewBounds(); };
      Move += delegate { NotifyWebViewPosition(); };
      Activated += delegate { NotifyWebViewPosition(); };
      Shown += delegate {
        NativeWin32.ApplyTitlebarTheme(Handle, !_isLightTheme);
        if (!_opts.SelfTest) {
          WritePidFile();
          InitializeTrayIcon();
          try {
            NativeWin32.ShowWindow(Handle, 9);
            TopMost = true;
            TopMost = false;
            NativeWin32.BringWindowToTop(Handle);
            NativeWin32.SetForegroundWindow(Handle);
            Activate();
          } catch { }
        }
        InitializeWebView2();
      };
      FormClosing += delegate(object sender, FormClosingEventArgs e) {
        if (!_opts.SelfTest && !_forceExit && e.CloseReason == CloseReason.UserClosing && !ShouldCloseDaemonOnExit()) {
          e.Cancel = true;
          PersistWindowState();
          HideToTray();
          return;
        }
        try { NativeWin32.RemoveProp(Handle, NativeWin32.WINDOW_PROP_NAME); } catch { }
        if (!_opts.SelfTest) {
          PersistWindowState();
          RemovePidFile();
          DisposeTrayIcon();
          if (_forceExit || ShouldCloseDaemonOnExit()) {
            ShutdownDaemonNow();
          }
        }
        try { if (_controller != null) { _controller.Close(); _controller = null; } } catch { }
      };

      if (opts.SelfTest) {
        _selfTestTimer = new System.Windows.Forms.Timer();
        _selfTestTimer.Interval = Math.Max(3000, opts.SelfTestTimeoutMs);
        _selfTestTimer.Tick += delegate { _selfTestTimer.Stop(); FinishSelfTest(false, "Timed out"); };
        _selfTestTimer.Start();
      }
    }

    private bool ShouldCloseDaemonOnExit() {
      try {
        bool shouldClose = false;
        if (!string.IsNullOrEmpty(_opts.DataDir)) {
          string cfgPath = Path.Combine(_opts.DataDir, "config.json");
          if (File.Exists(cfgPath)) {
            string txt = File.ReadAllText(cfgPath, Encoding.UTF8);
            Match m = Regex.Match(txt, "\\"closeDaemonOnExit\\"\\\\s*:\\\\s*(true|false)", RegexOptions.IgnoreCase);
            if (m.Success) shouldClose = string.Equals(m.Groups[1].Value, "true", StringComparison.OrdinalIgnoreCase);
          }
        }
        return shouldClose;
      } catch { return false; }
    }

    private void ShutdownDaemonNow() {
      try {
        string url = string.Format(CultureInfo.InvariantCulture, "http://127.0.0.1:{0}/api/daemon/shutdown", _baseUri.Port);
        HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
        req.Method = "POST";
        req.ContentType = "application/json";
        req.Timeout = 400;
        req.Proxy = null;
        byte[] payload = Encoding.UTF8.GetBytes("{}");
        req.ContentLength = payload.Length;
        using (Stream s = req.GetRequestStream()) s.Write(payload, 0, payload.Length);
        using (HttpWebResponse res = (HttpWebResponse)req.GetResponse()) { }
      } catch { }
    }

    private void InitializeTrayIcon() {
      if (_trayIcon != null || _opts.SelfTest) return;
      try {
        ContextMenuStrip menu = new ContextMenuStrip();
        ToolStripMenuItem openItem = new ToolStripMenuItem("Open PrismDeck Studio");
        openItem.Click += delegate { RestoreFromTray(); };
        ToolStripMenuItem syncItem = new ToolStripMenuItem("Sync All AI Dashboards");
        syncItem.Click += delegate { TriggerDaemonSyncAsync(); };
        ToolStripMenuItem quitItem = new ToolStripMenuItem("Quit PrismDeck Completely");
        quitItem.Click += delegate { _forceExit = true; Close(); };
        menu.Items.Add(openItem);
        menu.Items.Add(syncItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(quitItem);

        _trayIcon = new NotifyIcon();
        _trayIcon.Text = "PrismDeck — Background AI Glass Engine";
        try {
          if (Icon != null) _trayIcon.Icon = Icon;
          else _trayIcon.Icon = SystemIcons.Application;
        } catch { _trayIcon.Icon = SystemIcons.Application; }
        _trayIcon.ContextMenuStrip = menu;
        _trayIcon.DoubleClick += delegate { RestoreFromTray(); };
        _trayIcon.Visible = true;
      } catch { }
    }

    private void DisposeTrayIcon() {
      try {
        if (_trayIcon != null) {
          _trayIcon.Visible = false;
          _trayIcon.Dispose();
          _trayIcon = null;
        }
      } catch { }
    }

    private void HideToTray() {
      try {
        ShowInTaskbar = false;
        Hide();
        if (_trayIcon != null) {
          _trayIcon.ShowBalloonTip(1800, "PrismDeck Running in Background", "Click the tray icon anytime to reopen PrismDeck Studio.", ToolTipIcon.Info);
        }
      } catch { }
    }

    private void RestoreFromTray() {
      try {
        ShowInTaskbar = true;
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized || NativeWin32.IsIconic(Handle)) {
          NativeWin32.ShowWindow(Handle, NativeWin32.SW_RESTORE);
          WindowState = FormWindowState.Normal;
        }
        NativeWin32.ShowWindow(Handle, 9);
        TopMost = true;
        TopMost = false;
        NativeWin32.BringWindowToTop(Handle);
        NativeWin32.SetForegroundWindow(Handle);
        Activate();
      } catch { }
    }

    private void TriggerDaemonSyncAsync() {
      ThreadPool.QueueUserWorkItem(delegate {
        try {
          string url = string.Format(CultureInfo.InvariantCulture, "http://127.0.0.1:{0}/api/cdp/sync", _baseUri.Port);
          HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
          req.Method = "POST";
          req.ContentType = "application/json";
          req.Timeout = 1200;
          req.Proxy = null;
          req.ContentLength = 0;
          using (HttpWebResponse res = (HttpWebResponse)req.GetResponse()) { }
        } catch { }
      });
    }

    protected override void OnHandleCreated(EventArgs e) {
      base.OnHandleCreated(e);
      NativeWin32.ApplyTitlebarTheme(Handle, !_isLightTheme);
      try { NativeWin32.SetProp(Handle, NativeWin32.WINDOW_PROP_NAME, new IntPtr(1)); } catch { }
      if (!string.IsNullOrEmpty(_opts.IconPath) && File.Exists(_opts.IconPath)) {
        try {
          IntPtr hBig = NativeWin32.LoadImage(IntPtr.Zero, _opts.IconPath, NativeWin32.IMAGE_ICON, 48, 48, NativeWin32.LR_LOADFROMFILE);
          IntPtr hSmall = NativeWin32.LoadImage(IntPtr.Zero, _opts.IconPath, NativeWin32.IMAGE_ICON, 16, 16, NativeWin32.LR_LOADFROMFILE);
          if (hBig != IntPtr.Zero) NativeWin32.SendMessage(Handle, NativeWin32.WM_SETICON, new IntPtr(1), hBig);
          if (hSmall != IntPtr.Zero) NativeWin32.SendMessage(Handle, NativeWin32.WM_SETICON, IntPtr.Zero, hSmall);
        } catch { }
      }
    }

    protected override void WndProc(ref Message m) {
      if (_focusMessageId != 0 && (uint)m.Msg == _focusMessageId) {
        RestoreFromTray();
        m.Result = new IntPtr(1);
        return;
      }
      base.WndProc(ref m);
    }

    private void PersistWindowState() {
      if (_opts.SelfTest || string.IsNullOrEmpty(_opts.StatePath)) return;
      Rectangle rect = (WindowState == FormWindowState.Normal && !_isFullscreen) ? Bounds : RestoreBounds;
      WindowStateData s = new WindowStateData();
      s.X = rect.X; s.Y = rect.Y;
      s.Width = Math.Max(900, rect.Width); s.Height = Math.Max(620, rect.Height);
      s.Maximized = (WindowState == FormWindowState.Maximized && !_isFullscreen);
      s.Save(_opts.StatePath);
    }

    private void WritePidFile() {
      if (string.IsNullOrEmpty(_opts.PidPath)) return;
      try {
        string dir = Path.GetDirectoryName(_opts.PidPath);
        if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
        File.WriteAllText(_opts.PidPath, string.Format(CultureInfo.InvariantCulture, "{{\\"pid\\":{0},\\"hwnd\\":{1}}}\\n", Process.GetCurrentProcess().Id, Handle.ToInt64()), new UTF8Encoding(false));
      } catch { }
    }

    private void RemovePidFile() {
      try { if (!string.IsNullOrEmpty(_opts.PidPath) && File.Exists(_opts.PidPath)) File.Delete(_opts.PidPath); } catch { }
    }

    private void SyncWebViewBounds() {
      if (_controller == null) return;
      try {
        RECT r; r.Left = 0; r.Top = 0; r.Right = Math.Max(1, ClientSize.Width); r.Bottom = Math.Max(1, ClientSize.Height);
        _controller.put_Bounds(r);
      } catch { }
    }

    private void NotifyWebViewPosition() {
      try { if (_controller != null) _controller.NotifyParentWindowPositionChanged(); } catch { }
    }

    private bool IsInternalUri(string uriText) {
      if (string.IsNullOrEmpty(uriText) || uriText.StartsWith("about:", StringComparison.OrdinalIgnoreCase)) return true;
      Uri parsed;
      if (!Uri.TryCreate(uriText, UriKind.Absolute, out parsed)) return true;
      bool isLocal = string.Equals(parsed.Host, "127.0.0.1", StringComparison.OrdinalIgnoreCase) || string.Equals(parsed.Host, "localhost", StringComparison.OrdinalIgnoreCase);
      return isLocal && parsed.Port == _baseUri.Port;
    }

    private static string FindEmbeddedWebViewDll(string preferredPath) {
      if (!string.IsNullOrEmpty(preferredPath) && File.Exists(preferredPath)) return preferredPath;
      string archDir = IntPtr.Size == 8 ? "x64" : "x86";
      string[] roots = new string[] {
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "EdgeWebView", "Application"),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "EdgeWebView", "Application")
      };
      string best = ""; Version bestVer = new Version(0, 0, 0, 0);
      foreach (string root in roots) {
        if (string.IsNullOrEmpty(root) || !Directory.Exists(root)) continue;
        foreach (string dir in Directory.GetDirectories(root)) {
          Version v;
          if (!Version.TryParse(Path.GetFileName(dir), out v)) continue;
          string cand = Path.Combine(dir, "EBWebView", archDir, "EmbeddedBrowserWebView.dll");
          if (File.Exists(cand) && v >= bestVer) { bestVer = v; best = cand; }
        }
      }
      return best;
    }

    private void InitializeWebView2() {
      string dllPath = FindEmbeddedWebViewDll(_opts.WebView2DllPath);
      if (string.IsNullOrEmpty(dllPath)) { HandleFatalInitError("WebView2 Runtime not found."); return; }
      _webViewDllModule = NativeWin32.LoadLibraryEx(dllPath, IntPtr.Zero, NativeWin32.LOAD_WITH_ALTERED_SEARCH_PATH);
      IntPtr procPtr = NativeWin32.GetProcAddress(_webViewDllModule, "CreateWebViewEnvironmentWithOptionsInternal");
      if (procPtr == IntPtr.Zero) { HandleFatalInitError("WebView2 entry point missing."); return; }
      string userDataDir = string.IsNullOrEmpty(_opts.UserDataDir) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PrismDeckStudio", "webview2") : _opts.UserDataDir;
      try { if (!Directory.Exists(userDataDir)) Directory.CreateDirectory(userDataDir); } catch { }
      var createEnv = (NativeWin32.CreateWebViewEnvironmentWithOptionsInternalDelegate)Marshal.GetDelegateForFunctionPointer(procPtr, typeof(NativeWin32.CreateWebViewEnvironmentWithOptionsInternalDelegate));
      var h = new EnvCompletedHandler(this);
      _comHandlers.Add(h);
      createEnv(false, 0, userDataDir, IntPtr.Zero, h);
    }

    internal void OnEnvironmentCreated(int errorCode, ICoreWebView2Environment env) {
      if (errorCode < 0 || env == null) { HandleFatalInitError("WebView2 env failed: 0x" + errorCode.ToString("X8")); return; }
      _env = env;
      var h = new CtrlCompletedHandler(this);
      _comHandlers.Add(h);
      _env.CreateCoreWebView2Controller(Handle, h);
    }

    internal void OnControllerCreated(int errorCode, ICoreWebView2Controller controller) {
      if (errorCode < 0 || controller == null) { HandleFatalInitError("WebView2 ctrl failed: 0x" + errorCode.ToString("X8")); return; }
      _controller = controller;
      try {
        ICoreWebView2Controller2 ctrl2 = controller as ICoreWebView2Controller2;
        if (ctrl2 != null) {
          COREWEBVIEW2_COLOR bg; bg.A = 255; bg.R = 7; bg.G = 11; bg.B = 20;
          ctrl2.put_DefaultBackgroundColor(bg);
          _darkBgVerified = true;
        }
      } catch { }
      ICoreWebView2 wv;
      _controller.get_CoreWebView2(out wv);
      _webview = wv;
      try {
        ICoreWebView2Settings s;
        if (_webview.get_Settings(out s) == 0 && s != null) {
          s.put_IsScriptEnabled(1);
          s.put_IsWebMessageEnabled(1);
          s.put_IsStatusBarEnabled(0);
          s.put_AreDevToolsEnabled(_opts.DevTools ? 1 : 0);
          s.put_AreDefaultContextMenusEnabled(0);
          s.put_IsZoomControlEnabled(0);
          ICoreWebView2Settings2 s2 = s as ICoreWebView2Settings2;
          if (s2 != null) {
            string ua;
            if (s2.get_UserAgent(out ua) == 0 && !string.IsNullOrEmpty(ua)) {
              string nextUa = ua.IndexOf("PrismDeckDesktop/", StringComparison.OrdinalIgnoreCase) >= 0 ? ua : (ua + " PrismDeckDesktop/2.0");
              if (s2.put_UserAgent(nextUa) == 0) _resolvedUserAgent = nextUa;
            }
          }
        }
        long tok;
        var nw = new NewWindowHandler(this); _comHandlers.Add(nw); _webview.add_NewWindowRequested(nw, out tok);
        var ns = new NavStartingHandler(this); _comHandlers.Add(ns); _webview.add_NavigationStarting(ns, out tok);
        var nc = new NavCompletedHandler(this); _comHandlers.Add(nc); _webview.add_NavigationCompleted(nc, out tok);
        var ak = new AccelKeyHandler(this); _comHandlers.Add(ak); _controller.add_AcceleratorKeyPressed(ak, out tok);
        var wm = new WebMessageHandler(this); _comHandlers.Add(wm); _webview.add_WebMessageReceived(wm, out tok);
      } catch { }
      SyncWebViewBounds();
      _controller.put_IsVisible(1);
      _webview.Navigate(_opts.Url);
    }

    internal void OnNewWindowRequested(ICoreWebView2NewWindowRequestedEventArgs args) {
      if (args == null) return;
      string uri; args.get_Uri(out uri); args.put_Handled(1);
      if (IsInternalUri(uri)) { if (_webview != null) _webview.Navigate(uri); }
      else try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true }); } catch { }
    }

    internal void OnNavigationStarting(ICoreWebView2NavigationStartingEventArgs args) {
      if (args == null) return;
      string uri; args.get_Uri(out uri);
      if (!string.IsNullOrEmpty(uri) && !IsInternalUri(uri)) {
        args.put_Cancel(1);
        try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true }); } catch { }
      }
    }

    internal void OnNavigationCompleted(ICoreWebView2NavigationCompletedEventArgs args) {
      if (!_opts.SelfTest || _selfTestCompleted) return;
      int ok = 0; if (args != null) args.get_IsSuccess(out ok);
      string src = ""; if (_webview != null) _webview.get_Source(out src); _navigatedSource = src ?? "";
      FinishSelfTest(ok != 0, ok != 0 ? "ok" : "nav-failed");
    }

    internal void OnWebMessageReceived(ICoreWebView2WebMessageReceivedEventArgs args) {
      if (args == null) return;
      string raw = null; args.TryGetWebMessageAsString(out raw);
      if (string.IsNullOrEmpty(raw)) return;
      if (raw.IndexOf("studio-theme", StringComparison.OrdinalIgnoreCase) >= 0) {
        bool isLight = raw.IndexOf("light", StringComparison.OrdinalIgnoreCase) >= 0;
        BeginInvoke(new Action(delegate {
          _isLightTheme = isLight;
          BackColor = isLight ? Color.FromArgb(243, 246, 251) : Color.FromArgb(7, 11, 20);
          NativeWin32.ApplyTitlebarTheme(Handle, !isLight);
        }));
      }
    }

    internal void OnAcceleratorKeyPressed(ICoreWebView2AcceleratorKeyPressedEventArgs args) {
      if (args == null) return;
      uint vk; args.get_VirtualKey(out vk);
      if (vk == NativeWin32.VK_F11) {
        args.put_Handled(1);
        BeginInvoke(new Action(delegate {
          if (!_isFullscreen) {
            _preFsBorderStyle = FormBorderStyle; _preFsWindowState = WindowState; _preFsBounds = Bounds;
            FormBorderStyle = FormBorderStyle.None; WindowState = FormWindowState.Normal;
            Bounds = Screen.FromHandle(Handle).Bounds; _isFullscreen = true;
          } else {
            _isFullscreen = false; FormBorderStyle = _preFsBorderStyle; Bounds = _preFsBounds;
            WindowState = _preFsWindowState;
          }
          SyncWebViewBounds();
        }));
      }
    }

    private void FinishSelfTest(bool ok, string reason) {
      if (_selfTestCompleted) return;
      _selfTestCompleted = true;
      SelfTestExitCode = ok ? 0 : 2;
      if (_selfTestTimer != null) _selfTestTimer.Stop();
      if (!string.IsNullOrEmpty(_opts.SelfTestOut)) {
        try {
          File.WriteAllText(_opts.SelfTestOut, string.Format(CultureInfo.InvariantCulture, "{{\\"ok\\":{0},\\"reason\\":\\"{1}\\",\\"darkBgVerified\\":{2}}}\\n", ok ? "true" : "false", reason, _darkBgVerified ? "true" : "false"), new UTF8Encoding(false));
        } catch { }
      }
      BeginInvoke(new Action(Close));
    }

    private void HandleFatalInitError(string msg) {
      if (_opts.SelfTest) { FinishSelfTest(false, msg); return; }
      Controls.Add(new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, ForeColor = Color.Salmon, Text = "PrismDeck WebView2 Error:\\n" + msg });
    }

    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public sealed class EnvCompletedHandler : ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler {
      private readonly StudioForm _o; internal EnvCompletedHandler(StudioForm o) { _o = o; }
      public int Invoke(int e, ICoreWebView2Environment env) { _o.OnEnvironmentCreated(e, env); return 0; }
    }
    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public sealed class CtrlCompletedHandler : ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
      private readonly StudioForm _o; internal CtrlCompletedHandler(StudioForm o) { _o = o; }
      public int Invoke(int e, ICoreWebView2Controller c) { _o.OnControllerCreated(e, c); return 0; }
    }
    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public sealed class NewWindowHandler : ICoreWebView2NewWindowRequestedEventHandler {
      private readonly StudioForm _o; internal NewWindowHandler(StudioForm o) { _o = o; }
      public int Invoke(ICoreWebView2 s, ICoreWebView2NewWindowRequestedEventArgs a) { _o.OnNewWindowRequested(a); return 0; }
    }
    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public sealed class NavStartingHandler : ICoreWebView2NavigationStartingEventHandler {
      private readonly StudioForm _o; internal NavStartingHandler(StudioForm o) { _o = o; }
      public int Invoke(ICoreWebView2 s, ICoreWebView2NavigationStartingEventArgs a) { _o.OnNavigationStarting(a); return 0; }
    }
    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public sealed class NavCompletedHandler : ICoreWebView2NavigationCompletedEventHandler {
      private readonly StudioForm _o; internal NavCompletedHandler(StudioForm o) { _o = o; }
      public int Invoke(ICoreWebView2 s, ICoreWebView2NavigationCompletedEventArgs a) { _o.OnNavigationCompleted(a); return 0; }
    }
    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public sealed class AccelKeyHandler : ICoreWebView2AcceleratorKeyPressedEventHandler {
      private readonly StudioForm _o; internal AccelKeyHandler(StudioForm o) { _o = o; }
      public int Invoke(ICoreWebView2Controller s, ICoreWebView2AcceleratorKeyPressedEventArgs a) { _o.OnAcceleratorKeyPressed(a); return 0; }
    }
    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    public sealed class WebMessageHandler : ICoreWebView2WebMessageReceivedEventHandler {
      private readonly StudioForm _o; internal WebMessageHandler(StudioForm o) { _o = o; }
      public int Invoke(ICoreWebView2 s, ICoreWebView2WebMessageReceivedEventArgs a) { _o.OnWebMessageReceived(a); return 0; }
    }
  }

  internal static class Program {
    private static string FindRepoRoot() {
      string dir = AppDomain.CurrentDomain.BaseDirectory;
      for (int i = 0; i < 6 && !string.IsNullOrEmpty(dir); i++) {
        if (File.Exists(Path.Combine(dir, "cli", "studio.mjs"))) return dir;
        DirectoryInfo p = Directory.GetParent(dir.TrimEnd('\\\\', '/'));
        dir = p != null ? p.FullName : null;
      }
      return "";
    }

    private static string FindNodeExe() {
      string[] fallbacks = new string[] {
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "nodejs", "node.exe")
      };
      foreach (string f in fallbacks) if (File.Exists(f)) return f;
      return "node.exe";
    }

    private static bool CheckHealth(int port) {
      try {
        HttpWebRequest req = (HttpWebRequest)WebRequest.Create(string.Format(CultureInfo.InvariantCulture, "http://127.0.0.1:{0}/api/health", port));
        req.Timeout = 250; req.Proxy = null;
        using (HttpWebResponse res = (HttpWebResponse)req.GetResponse()) return ((int)res.StatusCode >= 200 && (int)res.StatusCode < 300);
      } catch { return false; }
    }

    private static void EnsureBackend(StudioOptions opts) {
      string repo = FindRepoRoot();
      if (!string.IsNullOrEmpty(repo)) {
        string dataDir = Path.Combine(repo, ".prismdeck-data");
        opts.DataDir = dataDir;
        if (string.IsNullOrEmpty(opts.UserDataDir)) opts.UserDataDir = Path.Combine(dataDir, "webview2-profile");
        if (string.IsNullOrEmpty(opts.StatePath)) opts.StatePath = Path.Combine(dataDir, "desktop-window.json");
        if (string.IsNullOrEmpty(opts.PidPath)) opts.PidPath = Path.Combine(dataDir, "desktop-app.pid");
        if (string.IsNullOrEmpty(opts.IconPath)) opts.IconPath = Path.Combine(dataDir, "bin", "prismdeck.ico");
      }
      Uri u; int port = Uri.TryCreate(opts.Url, UriKind.Absolute, out u) ? u.Port : 19430;
      if (CheckHealth(port) || string.IsNullOrEmpty(repo)) return;
      string script = Path.Combine(repo, "cli", "studio.mjs");
      if (!File.Exists(script)) return;
      Process.Start(new ProcessStartInfo(FindNodeExe(), string.Format(CultureInfo.InvariantCulture, "\\"{0}\\" --port {1}", script, port)) {
        WorkingDirectory = repo, UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden
      });
      DateTime deadline = DateTime.UtcNow.AddMilliseconds(8000);
      while (DateTime.UtcNow < deadline && !CheckHealth(port)) Thread.Sleep(100);
    }

    private static string GetArg(string[] args, string k, string fb) {
      for (int i = 0; i < args.Length; i++) {
        if (string.Equals(args[i], k, StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) return args[i + 1];
      }
      return fb;
    }

    private static bool HasFlag(string[] args, string k) {
      foreach (string a in args) if (string.Equals(a, k, StringComparison.OrdinalIgnoreCase)) return true;
      return false;
    }

    [STAThread]
    public static int Main(string[] args) {
      try { NativeWin32.SetCurrentProcessExplicitAppUserModelID(NativeWin32.APP_USER_MODEL_ID); } catch { }
      try { if (!NativeWin32.SetProcessDpiAwarenessContext(NativeWin32.DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2)) NativeWin32.SetProcessDPIAware(); } catch { }
      StudioOptions opts = new StudioOptions();
      opts.Url = GetArg(args, "--url", opts.Url);
      opts.UserDataDir = GetArg(args, "--user-data-dir", "");
      opts.StatePath = GetArg(args, "--state", "");
      opts.PidPath = GetArg(args, "--pid-file", "");
      opts.IconPath = GetArg(args, "--icon", "");
      opts.DataDir = GetArg(args, "--data-dir", "");
      opts.WebView2DllPath = GetArg(args, "--webview2-dll", "");
      opts.SelfTest = HasFlag(args, "--self-test");
      opts.SelfTestOut = GetArg(args, "--self-test-out", "");

      uint focusMsg = NativeWin32.RegisterWindowMessage("PrismDeckStudio_FocusWindow");
      if (!opts.SelfTest) {
        EnsureBackend(opts);
        bool createdNew;
        using (Mutex mutex = new Mutex(true, opts.MutexName, out createdNew)) {
          if (!createdNew) {
            try { NativeWin32.AllowSetForegroundWindow(-1); } catch { }
            NativeWin32.PostMessage(NativeWin32.HWND_BROADCAST, focusMsg, IntPtr.Zero, IntPtr.Zero);
            return 0;
          }
          Application.EnableVisualStyles();
          Application.SetCompatibleTextRenderingDefault(false);
          using (StudioForm f = new StudioForm(opts, focusMsg)) Application.Run(f);
          GC.KeepAlive(mutex);
          return 0;
        }
      }
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      using (StudioForm tf = new StudioForm(opts, focusMsg)) {
        Application.Run(tf);
        return tf.SelfTestExitCode;
      }
    }
  }
}
`;

export const NATIVE_HOST_SOURCE_HASH = crypto
  .createHash('sha256')
  .update(NATIVE_HOST_CS_SOURCE)
  .update('\0')
  .update(ICON_DESIGN_VERSION)
  .digest('hex')
  .slice(0, 16);

function compareSemverStrings(a, b) {
  const pa = String(a || '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function getDesktopPaths(options = {}) {
  const dataDir = resolveDataDir(options);
  const binDir = path.join(dataDir, 'bin');
  const isDefault = path.resolve(dataDir).toLowerCase() === path.resolve(REPO_ROOT, '.prismdeck-data').toLowerCase();
  return {
    dataDir,
    binDir,
    isDefaultDataDir: isDefault,
    binaryPath: path.join(binDir, STUDIO_BINARY_NAME),
    distBinaryPath: isDefault ? path.join(REPO_ROOT, 'dist', DIST_BINARY_NAME) : null,
    sourceHashPath: path.join(binDir, 'PrismDeckStudio.sha256'),
    iconPath: path.join(binDir, 'prismdeck.ico'),
    statePath: path.join(dataDir, 'desktop-window.json'),
    pidPath: path.join(dataDir, 'desktop-app.pid'),
    webView2ProfileDir: path.join(dataDir, 'webview2-profile'),
  };
}

export function findCscCompiler(options = {}) {
  if ((options.platform ?? process.platform) !== 'win32') return '';
  const winDir = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
  for (const c of [
    path.join(winDir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(winDir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ]) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

export function findWebView2Runtime(options = {}) {
  if ((options.platform ?? process.platform) !== 'win32') {
    return { available: false, version: '', dllPath: '' };
  }
  const arch = process.arch === 'ia32' ? 'x86' : 'x64';
  const roots = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'EdgeWebView', 'Application'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'EdgeWebView', 'Application'),
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Microsoft', 'EdgeWebView', 'Application'),
  ];
  let best = null;
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
      if (!ent.isDirectory() || !/^\d+\.\d+\.\d+\.\d+$/.test(ent.name)) continue;
      const dllPath = path.join(root, ent.name, 'EBWebView', arch, 'EmbeddedBrowserWebView.dll');
      if (fs.existsSync(dllPath) && (!best || compareSemverStrings(ent.name, best.version) > 0)) {
        best = { available: true, version: ent.name, dllPath };
      }
    }
  }
  return best || { available: false, version: '', dllPath: '' };
}

export function detectDesktopCapabilities(options = {}) {
  const platform = options.platform ?? process.platform;
  const paths = getDesktopPaths(options);
  const cscPath = findCscCompiler(options);
  const webView2 = findWebView2Runtime(options);
  return {
    platform,
    supported: platform === 'win32' && webView2.available,
    mode: platform === 'win32' && webView2.available ? 'native-webview2' : 'browser',
    cscAvailable: Boolean(cscPath),
    cscPath,
    webView2Available: webView2.available,
    webView2Version: webView2.version,
    webView2DllPath: webView2.dllPath,
    binaryPath: paths.binaryPath,
    binaryExists: fs.existsSync(paths.binaryPath),
    distBinaryPath: paths.distBinaryPath,
    distBinaryExists: Boolean(paths.distBinaryPath && fs.existsSync(paths.distBinaryPath)),
    iconPath: paths.iconPath,
    statePath: paths.statePath,
    pidPath: paths.pidPath,
    webView2ProfileDir: paths.webView2ProfileDir,
  };
}

export function getDesktopStatus(options = {}) {
  return detectDesktopCapabilities(options);
}

export function buildNativeStudioBinary(options = {}) {
  const cap = detectDesktopCapabilities(options);
  const paths = getDesktopPaths(options);
  fs.mkdirSync(paths.binDir, { recursive: true });
  const iconInfo = ensureStudioIcon(paths.binDir);

  if (cap.platform !== 'win32') throw new Error('Native binary build is Windows-only.');
  if (!cap.cscAvailable) throw new Error('csc.exe not found.');

  const upToDate =
    !options.force &&
    fs.existsSync(paths.binaryPath) &&
    fs.existsSync(paths.sourceHashPath) &&
    fs.readFileSync(paths.sourceHashPath, 'utf8').trim() === NATIVE_HOST_SOURCE_HASH;

  if (!upToDate) {
    const csPath = path.join(paths.binDir, `PrismDeckStudio.${process.pid}.cs`);
    const tmpExe = path.join(paths.binDir, `PrismDeckStudio.${process.pid}.tmp.exe`);
    fs.writeFileSync(csPath, NATIVE_HOST_CS_SOURCE, 'utf8');
    try {
      execFileSync(
        cap.cscPath,
        [
          '/nologo',
          '/optimize+',
          '/target:winexe',
          `/platform:${cap.cscPath.toLowerCase().includes('framework64') ? 'x64' : 'x86'}`,
          `/win32icon:${iconInfo.iconPath}`,
          `/out:${tmpExe}`,
          '/reference:System.Windows.Forms.dll',
          '/reference:System.Drawing.dll',
          csPath,
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 25000 }
      );
      fs.renameSync(tmpExe, paths.binaryPath);
      fs.writeFileSync(paths.sourceHashPath, `${NATIVE_HOST_SOURCE_HASH}\n`, 'utf8');
    } finally {
      try {
        if (fs.existsSync(csPath)) fs.rmSync(csPath, { force: true });
        if (fs.existsSync(tmpExe)) fs.rmSync(tmpExe, { force: true });
      } catch {
        // Ignore
      }
    }
  }

  if (paths.distBinaryPath) {
    fs.mkdirSync(path.dirname(paths.distBinaryPath), { recursive: true });
    try {
      fs.copyFileSync(paths.binaryPath, paths.distBinaryPath);
    } catch {
      // Ignore if running & locked
    }
  }

  const stat = fs.statSync(paths.binaryPath);
  return {
    built: !upToDate,
    cached: upToDate,
    binaryPath: paths.binaryPath,
    distBinaryPath: paths.distBinaryPath,
    iconPath: iconInfo.iconPath,
    hash: NATIVE_HOST_SOURCE_HASH,
    sizeBytes: stat.size,
  };
}

export async function launchNativeDesktopStudio(options = {}) {
  const studioUrl = `${String(options.studioUrl || 'http://127.0.0.1:19430').replace(/\/+$/, '')}/?desktop=1`;
  const cap = detectDesktopCapabilities(options);
  if (cap.mode === 'native-webview2') {
    const build = buildNativeStudioBinary(options);
    const exe = build.distBinaryPath && fs.existsSync(build.distBinaryPath) ? build.distBinaryPath : build.binaryPath;
    const child = spawn(
      exe,
      [
        '--url',
        studioUrl,
        '--user-data-dir',
        cap.webView2ProfileDir,
        '--state',
        cap.statePath,
        '--pid-file',
        cap.pidPath,
        '--icon',
        build.iconPath,
        '--data-dir',
        resolveDataDir(options),
      ],
      { detached: true, stdio: 'ignore', windowsHide: false }
    );
    child.unref?.();
    return { ok: true, mode: 'native-webview2', binaryPath: exe, pid: child.pid || null, url: studioUrl };
  }
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/c', 'start', '', studioUrl], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref?.();
    return { ok: true, mode: 'browser', pid: child.pid || null, url: studioUrl };
  }
  return { ok: true, mode: 'browser', url: studioUrl };
}

export async function createDesktopShortcuts(options = {}) {
  if (process.platform !== 'win32') return { ok: false, shortcuts: [] };
  const paths = getDesktopPaths(options);
  const build = buildNativeStudioBinary(options);
  const exe = build.distBinaryPath && fs.existsSync(build.distBinaryPath) ? build.distBinaryPath : build.binaryPath;
  const targets = [
    path.join(
      process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      `${STUDIO_APP_NAME}.lnk`
    ),
  ];
  if (options.includeDesktop !== false) {
    const desk = fs.existsSync(path.join(os.homedir(), 'OneDrive', 'Desktop'))
      ? path.join(os.homedir(), 'OneDrive', 'Desktop')
      : path.join(os.homedir(), 'Desktop');
    if (fs.existsSync(desk)) targets.push(path.join(desk, `${STUDIO_APP_NAME}.lnk`));
  }

  const ps = `
$sh = New-Object -ComObject WScript.Shell
$inp = $env:PRISMDECK_SC | ConvertFrom-Json
$out = @()
foreach ($p in @($inp.targets)) {
  $sc = $sh.CreateShortcut($p)
  $sc.TargetPath = [string]$inp.exe
  $sc.WorkingDirectory = [string]$inp.cwd
  $sc.IconLocation = ([string]$inp.exe + ",0")
  $sc.Description = "PrismDeck Multi-AI Glass & Wallpaper Studio"
  $sc.Save()
  $out += $p
}
[PSCustomObject]@{ ok = $true; shortcuts = $out } | ConvertTo-Json -Compress
`;
  const encoded = Buffer.from(ps, 'utf16le').toString('base64');
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    {
      windowsHide: true,
      timeout: 10000,
      env: { ...process.env, PRISMDECK_SC: JSON.stringify({ targets, exe, cwd: REPO_ROOT }) },
    }
  );
  const parsed = JSON.parse(String(stdout || '{}').trim() || '{}');
  return { ok: Boolean(parsed.ok), shortcuts: parsed.shortcuts || [], exe };
}
