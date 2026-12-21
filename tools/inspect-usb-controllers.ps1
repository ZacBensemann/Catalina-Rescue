<#
.SYNOPSIS
  Read-only Windows HID descriptor inspector for MAYDAY: PACIFIC USB flight controllers.
.DESCRIPTION
  Enumerates all connected HID Joysticks, Gamepads, and Multi-Axis Flight Controllers
  (UsagePage 0x01, Usage 0x04 / 0x05 / 0x08), displays their exact VID:PID, button counts,
  and axis usages, and emits a ready-to-paste ControllerDriverSpec JSON template for
  src/input/ControllerDrivers.ts.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\tools\inspect-usb-controllers.ps1
#>

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class MaydayHidScanner {
  [StructLayout(LayoutKind.Sequential)]
  public struct HIDD_ATTRIBUTES {
    public int Size;
    public ushort VendorID;
    public ushort ProductID;
    public ushort VersionNumber;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct HIDP_CAPS {
    public ushort Usage;
    public ushort UsagePage;
    public ushort InputReportByteLength;
    public ushort OutputReportByteLength;
    public ushort FeatureReportByteLength;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 17)] public ushort[] Reserved;
    public ushort NumberLinkCollectionNodes;
    public ushort NumberInputButtonCaps;
    public ushort NumberInputValueCaps;
    public ushort NumberInputDataIndices;
    public ushort NumberOutputButtonCaps;
    public ushort NumberOutputValueCaps;
    public ushort NumberOutputDataIndices;
    public ushort NumberFeatureButtonCaps;
    public ushort NumberFeatureValueCaps;
    public ushort NumberFeatureDataIndices;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct HIDP_VALUE_CAPS {
    public ushort UsagePage;
    public byte ReportID;
    [MarshalAs(UnmanagedType.U1)] public bool IsAlias;
    public ushort BitField;
    public ushort LinkCollection;
    public ushort LinkUsage;
    public ushort LinkUsagePage;
    [MarshalAs(UnmanagedType.U1)] public bool IsRange;
    [MarshalAs(UnmanagedType.U1)] public bool IsStringRange;
    [MarshalAs(UnmanagedType.U1)] public bool IsDesignatorRange;
    [MarshalAs(UnmanagedType.U1)] public bool IsAbsolute;
    [MarshalAs(UnmanagedType.U1)] public bool HasNull;
    public byte Reserved;
    public ushort BitSize;
    public ushort ReportCount;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 5)] public ushort[] Reserved2;
    public uint UnitsExp;
    public uint Units;
    public int LogicalMin;
    public int LogicalMax;
    public int PhysicalMin;
    public int PhysicalMax;
    public ushort UsageMin;
    public ushort UsageMax;
    public ushort StringMin;
    public ushort StringMax;
    public ushort DesignatorMin;
    public ushort DesignatorMax;
    public ushort DataIndexMin;
    public ushort DataIndexMax;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct HIDP_BUTTON_CAPS {
    public ushort UsagePage;
    public byte ReportID;
    [MarshalAs(UnmanagedType.U1)] public bool IsAlias;
    public ushort BitField;
    public ushort LinkCollection;
    public ushort LinkUsage;
    public ushort LinkUsagePage;
    [MarshalAs(UnmanagedType.U1)] public bool IsRange;
    [MarshalAs(UnmanagedType.U1)] public bool IsStringRange;
    [MarshalAs(UnmanagedType.U1)] public bool IsDesignatorRange;
    [MarshalAs(UnmanagedType.U1)] public bool IsAbsolute;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 10)] public uint[] Reserved;
    public ushort UsageMin;
    public ushort UsageMax;
    public ushort StringMin;
    public ushort StringMax;
    public ushort DesignatorMin;
    public ushort DesignatorMax;
    public ushort DataIndexMin;
    public ushort DataIndexMax;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct SP_DEVICE_INTERFACE_DATA {
    public int cbSize;
    public Guid InterfaceClassGuid;
    public int Flags;
    public IntPtr Reserved;
  }

  public class DeviceInfo {
    public string Vid;
    public string Pid;
    public string Manufacturer;
    public string Product;
    public ushort Usage;
    public int ButtonCount;
    public List<string> Axes = new List<string>();
    public List<int> RawIndices = new List<int>();
    public bool HasHat;
  }

  [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid hidGuid);
  [DllImport("hid.dll", SetLastError = true)] static extern bool HidD_GetAttributes(IntPtr handle, ref HIDD_ATTRIBUTES attrs);
  [DllImport("hid.dll", CharSet = CharSet.Unicode)] static extern bool HidD_GetProductString(IntPtr handle, StringBuilder buf, int len);
  [DllImport("hid.dll", CharSet = CharSet.Unicode)] static extern bool HidD_GetManufacturerString(IntPtr handle, StringBuilder buf, int len);
  [DllImport("hid.dll")] static extern bool HidD_GetPreparsedData(IntPtr handle, out IntPtr preparsed);
  [DllImport("hid.dll")] static extern bool HidD_FreePreparsedData(IntPtr preparsed);
  [DllImport("hid.dll")] static extern int HidP_GetCaps(IntPtr preparsed, out HIDP_CAPS caps);
  [DllImport("hid.dll")] static extern int HidP_GetValueCaps(int reportType, [Out] HIDP_VALUE_CAPS[] valueCaps, ref ushort len, IntPtr preparsed);
  [DllImport("hid.dll")] static extern int HidP_GetButtonCaps(int reportType, [Out] HIDP_BUTTON_CAPS[] buttonCaps, ref ushort len, IntPtr preparsed);

  [DllImport("setupapi.dll", SetLastError = true)] static extern IntPtr SetupDiGetClassDevs(ref Guid classGuid, IntPtr enumerator, IntPtr hwnd, uint flags);
  [DllImport("setupapi.dll", SetLastError = true)] static extern bool SetupDiEnumDeviceInterfaces(IntPtr devInfo, IntPtr devInfoData, ref Guid interfaceClassGuid, uint index, ref SP_DEVICE_INTERFACE_DATA data);
  [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr devInfo, ref SP_DEVICE_INTERFACE_DATA data, IntPtr detail, uint detailSize, out uint reqSize, IntPtr devInfoData);
  [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr devInfo);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateFile(string name, uint access, uint share, IntPtr sec, uint creation, uint flags, IntPtr template);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

  static string UsageName(ushort page, ushort usage) {
    if (page == 0x01) {
      switch (usage) {
        case 0x30: return "X"; case 0x31: return "Y"; case 0x32: return "Z";
        case 0x33: return "Rx"; case 0x34: return "Ry"; case 0x35: return "Rz";
        case 0x36: return "Slider"; case 0x37: return "Dial"; case 0x38: return "Wheel";
        case 0x39: return "HatSwitch";
      }
    }
    return string.Format("0x{0:X2}:0x{1:X2}", page, usage);
  }

  public static List<DeviceInfo> Scan() {
    var list = new List<DeviceInfo>();
    Guid hidGuid;
    HidD_GetHidGuid(out hidGuid);
    IntPtr devInfo = SetupDiGetClassDevs(ref hidGuid, IntPtr.Zero, IntPtr.Zero, 0x12);
    var ifData = new SP_DEVICE_INTERFACE_DATA { cbSize = Marshal.SizeOf(typeof(SP_DEVICE_INTERFACE_DATA)) };
    uint idx = 0;
    while (SetupDiEnumDeviceInterfaces(devInfo, IntPtr.Zero, ref hidGuid, idx++, ref ifData)) {
      uint reqSize;
      SetupDiGetDeviceInterfaceDetail(devInfo, ref ifData, IntPtr.Zero, 0, out reqSize, IntPtr.Zero);
      IntPtr detail = Marshal.AllocHGlobal((int)reqSize);
      try {
        Marshal.WriteInt32(detail, IntPtr.Size == 8 ? 8 : 6);
        if (!SetupDiGetDeviceInterfaceDetail(devInfo, ref ifData, detail, reqSize, out reqSize, IntPtr.Zero)) continue;
        string path = Marshal.PtrToStringUni(IntPtr.Add(detail, 4));
        IntPtr h = CreateFile(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
        if (h == new IntPtr(-1)) continue;
        try {
          var attrs = new HIDD_ATTRIBUTES { Size = Marshal.SizeOf(typeof(HIDD_ATTRIBUTES)) };
          if (!HidD_GetAttributes(h, ref attrs)) continue;
          IntPtr pp;
          if (!HidD_GetPreparsedData(h, out pp)) continue;
          try {
            HIDP_CAPS caps;
            HidP_GetCaps(pp, out caps);
            if (caps.UsagePage != 0x01 || (caps.Usage != 0x04 && caps.Usage != 0x05 && caps.Usage != 0x08)) continue;
            var mfg = new StringBuilder(128);
            var prod = new StringBuilder(128);
            HidD_GetManufacturerString(h, mfg, 256);
            HidD_GetProductString(h, prod, 256);
            var di = new DeviceInfo {
              Vid = string.Format("{0:x4}", attrs.VendorID),
              Pid = string.Format("{0:x4}", attrs.ProductID),
              Manufacturer = mfg.ToString().Trim(),
              Product = prod.ToString().Trim(),
              Usage = caps.Usage
            };
            ushort bLen = caps.NumberInputButtonCaps;
            if (bLen > 0) {
              var bc = new HIDP_BUTTON_CAPS[bLen];
              HidP_GetButtonCaps(0, bc, ref bLen, pp);
              for (int i = 0; i < bLen; i++) {
                if (bc[i].UsagePage == 0x09) {
                  di.ButtonCount += (bc[i].UsageMax - bc[i].UsageMin + 1);
                }
              }
            }
            ushort vLen = caps.NumberInputValueCaps;
            if (vLen > 0) {
              var vc = new HIDP_VALUE_CAPS[vLen];
              HidP_GetValueCaps(0, vc, ref vLen, pp);
              for (int i = 0; i < vLen; i++) {
                string name = UsageName(vc[i].UsagePage, vc[i].UsageMin);
                if (vc[i].UsagePage == 0x01 && vc[i].UsageMin >= 0x30 && vc[i].UsageMin <= 0x39) {
                  if (vc[i].UsageMin == 0x39) di.HasHat = true;
                  di.Axes.Add(string.Format("{0}(raw={1},data={2},bits={3},log=[{4}..{5}])",
                    name, vc[i].UsageMin - 0x30, vc[i].DataIndexMin, vc[i].BitSize, vc[i].LogicalMin, vc[i].LogicalMax));
                  di.RawIndices.Add(vc[i].UsageMin - 0x30);
                } else {
                  di.Axes.Add(string.Format("{0}(vendor,data={1},bits={2})", name, vc[i].DataIndexMin, vc[i].BitSize));
                }
              }
            }
            list.Add(di);
          } finally { HidD_FreePreparsedData(pp); }
        } finally { CloseHandle(h); }
      } finally { Marshal.FreeHGlobal(detail); }
    }
    SetupDiDestroyDeviceInfoList(devInfo);
    return list;
  }
}
"@

$devices = [MaydayHidScanner]::Scan()
if ($devices.Count -eq 0) {
  Write-Host "No HID flight controllers or gamepads detected."
  exit 0
}

foreach ($d in $devices) {
  Write-Host "================================================================"
  Write-Host ("{0} {1}  [VID:{2} PID:{3}]  Usage=0x{4:X2}  Buttons={5}" -f $d.Manufacturer, $d.Product, $d.Vid.ToUpper(), $d.Pid.ToUpper(), $d.Usage, $d.ButtonCount)
  foreach ($a in $d.Axes) {
    Write-Host "  - $a"
  }

  $nameAll = "$($d.Manufacturer) $($d.Product)".Trim()
  $role = if ($nameAll -match 'pedal|rudder|tfrp') { 'pedals' }
          elseif ($nameAll -match 'throttle|quadrant|twcs') { 'throttle' }
          elseif ($nameAll -match 'yoke') { 'yoke' }
          elseif ($nameAll -match 'xbox|xinput|dualsense|dualshock|playstation') { 'gamepad' }
          else { 'stick' }

  $yawRaw = if ($d.RawIndices -contains 5) { 5 } elseif ($d.RawIndices -contains 2) { 2 } else { $null }
  $thrRaw = if ($d.RawIndices -contains 6) { 6 } elseif ($d.RawIndices -contains 2 -and $yawRaw -ne 2) { 2 } else { $null }
  $hatRaw = if ($d.HasHat) { 9 } else { $null }

  $spec = [ordered]@{
    id = "custom_$($d.Vid)_$($d.Pid)"
    name = $nameAll
    shortName = ($d.Product -replace '\s+', ' ').Trim().Substring(0, [Math]::Min(28, $d.Product.Length))
    role = $role
    isFlightHardware = ($role -ne 'gamepad')
    vidPids = @("$($d.Vid):$($d.Pid)")
    namePattern = [regex]::Escape($d.Product)
    controlsHint = "Stick: Roll/Pitch · Twist: Rudder · Slider: Throttle · Trigger: Fire · Hat: Trim/Look"
  }
  if ($role -eq 'stick') {
    $rawMap = [ordered]@{ roll = 0; pitch = 1 }
    if ($null -ne $yawRaw) { $rawMap.yaw = $yawRaw }
    if ($null -ne $thrRaw) { $rawMap.throttle = $thrRaw }
    if ($null -ne $hatRaw) { $rawMap.hat = $hatRaw }
    $spec.axisLayout = [ordered]@{ rawInput = $rawMap }
  }

  Write-Host "  ControllerDriverSpec JSON:"
  Write-Output ($spec | ConvertTo-Json -Depth 5)
}
