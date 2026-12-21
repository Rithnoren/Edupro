export type SettingsItem = {
  label: string;
  description?: string;
  icon: string;
  href?: string;
};

export const schoolSettingsItems: { label: string; href?: string; title?: string; note?: string }[] = [
  { label: "Name, Address & Logo", href: "/admin/settings/school#school-name", title: "Edit school information, address and logos." },
  { label: "Key Academic Functions", href: "/admin/settings/academic-functions" },
  { label: "Grades & Levels", href: "/admin/grades-levels", title: "Manage year groups." },
  { label: "Chat" },
  { label: "Discussions & User Mentions" },
  { label: "Quick Links" },
  { label: "Global ResourceBank & Pamoja" },
  { label: "ManageBac AI" },
  { label: "CAS & Service as Action" },
  { label: "Terminology" },
  { label: "Appearance", href: "/admin/settings/school#appearance", title: "Choose the school theme." },
  { label: "Brand Customisation" },
];

export const settingsGroups: { title: string; items: SettingsItem[] }[] = [
  {
    title: "General",
    items: [
      { label: "School Settings", description: "Configure your general school information.", icon: "school", href: "/admin/settings/school" },
      { label: "Services Manager", description: "Manage programmes, modules, and integrations.", icon: "services" },
    ],
  },
  {
    title: "Admin",
    items: [
      { label: "School Directory", description: "Browse students, parents, and staff.", icon: "directory" },
      { label: "Import Manager", description: "Upload school data in bulk.", icon: "import" },
      { label: "Data Exchange", description: "Configure and perform imports and exports.", icon: "exchange" },
      { label: "Attendance & Calendar", description: "Manage attendance and calendar settings.", icon: "calendar" },
      { label: "Behaviour & Discipline", description: "Manage behaviour and discipline settings.", icon: "behaviour" },
      { label: "Security & Permissions", description: "Manage security, privacy, and access permissions.", icon: "security" },
      { label: "Academic Terms", description: "Manage academic years and terms.", icon: "terms", href: "/admin/academic-calendar" },
      { label: "Billing", description: "Manage billing settings.", icon: "billing" },
      { label: "Integrations", description: "Manage connected services.", icon: "integrations" },
      { label: "Guides & Handbooks", description: "Manage handbooks and guides.", icon: "guides" },
      { label: "Develop", description: "Manage developer settings.", icon: "develop" },
    ],
  },
  {
    title: "Academics",
    items: [
      { label: "Curricula & Grading", description: "Manage curricula, programmes, and grade boundaries.", icon: "curricula", href: "/admin/curricula" },
      { label: "Cambridge Advanced", icon: "cambridge" },
      { label: "Cambridge IGCSE", icon: "cambridge" },
      { label: "Cambridge Lower Secondary", icon: "cambridge" },
      { label: "High School", icon: "academic" },
      { label: "Middle School", icon: "academic" },
      { label: "Primary School", icon: "academic" },
    ],
  },
];
