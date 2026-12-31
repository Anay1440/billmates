import { Bell, FileSpreadsheet, Link2, Palette, Settings2, UserRound } from "lucide-react";

export const sections = [
  ["profile", "Profile", UserRound, "Display name and default currency"],
  ["appearance", "Appearance", Palette, "Theme and color mode"],
  ["apps", "Connected apps", Link2, "Assistant access and permissions"],
  ["device", "This device", Bell, "Storage, notifications, installation and updates"],
  ["export", "Export data", FileSpreadsheet, "Download your records"],
  ["account", "Account", Settings2, "Sign out or delete your account"],
] as const;
