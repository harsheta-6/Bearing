export const workspaceTabs = [
  { label: "Today", icon: "＋" },
  { label: "History", icon: "≡" },
  { label: "This week", icon: "◇" },
  { label: "Profile", icon: "○" },
] as const;

export type WorkspaceTab = (typeof workspaceTabs)[number]["label"];
