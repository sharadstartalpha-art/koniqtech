import {
  LayoutDashboard,
  Building2,
  Building,
  Users,
  UserCog,
  Layers,
  ShieldCheck,
  CreditCard,
  Receipt,
  CircleDollarSign,
  BadgeDollarSign,
  ClipboardList,
  Target,
  Presentation,
  Megaphone,
  Mail,
  MessageSquare,
  LifeBuoy,
  BookOpen,
  Truck,
  Car,
  Package,
  Warehouse,
  Boxes,
  ShoppingCart,
  Wrench,
  Brain,
  Bot,
  Cpu,
  FileSearch,
  BarChart3,
  TrendingUp,
  PieChart,
  Activity,
  History,
  ScrollText,
  FileText,
  Database,
  KeyRound,
  Webhook,
  Settings,
  Palette,
  Shield,
  PlugZap,
  HardDrive,
  Server,
  LucideIcon,
  MonitorPlay,
  Send,
  UserCheck,
  Workflow,
} from "lucide-react"

/* ===========================================================
   TYPES
=========================================================== */

export interface AdminMenuItem {
  label: string

  href?: string

  icon: LucideIcon

  badge?: string

  children?: AdminMenuItem[]
}

export interface AdminMenuSection {
  title: string

  items: AdminMenuItem[]
}

/* ===========================================================
   ROLE KEYS
=========================================================== */

export const ROLE = {
  SUPER_ADMIN:
    "super_admin",

  PLATFORM_MANAGER:
    "platform_manager",

  PLATFORM_SALES:
    "platform_sales",

  SUPPORT:
    "support",

  FINANCE:
    "finance",


  CUSTOMER_SUCCESS:
    "customer_success",

  MARKETING:
    "marketing",

  DATA_ENTRY:
    "data_entry",
} as const

export type AdminRole =
  (typeof ROLE)[keyof typeof ROLE]

/* ===========================================================
   COMMON MENU ITEMS
=========================================================== */

const Dashboard: AdminMenuItem = {
  label: "Dashboard",
  href: "/admin/dashboard",
  icon: LayoutDashboard,
}

const Organizations: AdminMenuItem = {
  label: "Organizations",
  href: "/admin/organizations",
  icon: Building2,
}

const Employees: AdminMenuItem = {
  label: "Employees",
  href: "/admin/employees",
  icon: Users,
}

const Departments: AdminMenuItem = {
  label: "Departments",
  href: "/admin/departments",
  icon: Building,
}

const Teams: AdminMenuItem = {
  label: "Teams",
  href: "/admin/teams",
  icon: Layers,
}

const Roles: AdminMenuItem = {
  label: "Roles",
  href: "/admin/roles",
  icon: ShieldCheck,
}

const Attendance: AdminMenuItem = {
  label: "Attendance",
  href: "/admin/attendance",
  icon: ClipboardList,
}

const Payroll: AdminMenuItem = {
  label: "Payroll",
  href: "/admin/payroll",
  icon: BadgeDollarSign,
}

const Companies: AdminMenuItem = {
  label: "Companies",
  href: "/admin/companies",
  icon: Building2,
}

const Leads: AdminMenuItem = {
  label: "Leads",
  href: "/admin/leads",
  icon: Target,
}

const DemoRequests: AdminMenuItem = {
  label: "Demo Requests",
  href: "/admin/demos",
  icon: Presentation,
  badge: "NEW",
}

const Campaigns: AdminMenuItem = {
  label: "Campaigns",
  href: "/admin/campaigns",
  icon: Megaphone,
}

const EmailCenter: AdminMenuItem = {
  label: "Email Center",
  href: "/admin/email-center",
  icon: Mail,
}

const Newsletter: AdminMenuItem = {
  label: "Newsletter",
  href: "/admin/newsletter",
  icon: Mail,
}

const Templates: AdminMenuItem = {
  label: "Templates",
  href: "/admin/email-templates",
  icon: FileText,
}

const Subscriptions: AdminMenuItem = {
  label: "Subscriptions",
  href: "/admin/subscriptions",
  icon: CreditCard,
}

const Plans: AdminMenuItem = {
  label: "Plans",
  href: "/admin/plans",
  icon: BadgeDollarSign,
}


const Coupons: AdminMenuItem = {
  label: "Coupons",
  href: "/admin/coupons",
  icon: Receipt,
}

const Invoices: AdminMenuItem = {
  label: "Invoices",
  href: "/admin/invoices",
  icon: Receipt,
}

const Transactions: AdminMenuItem = {
  label: "Transactions",
  href: "/admin/transactions",
  icon: CircleDollarSign,
}

/* ===========================================================
   SUPER ADMIN MENU
=========================================================== */

export const SUPER_ADMIN_MENU: AdminMenuSection[] = [

  /* ------------------------------------------------------ */
  /* Dashboard */
  /* ------------------------------------------------------ */

  {
    title: "Dashboard",

    items: [
      Dashboard,
    ],
  },

  /* ------------------------------------------------------ */
  /* AI Workforce */
  /* ------------------------------------------------------ */

  {
    title: "AI Workforce",
    items: [
      {
        label: "AI Command Center",
        href: "/admin/ai",
        icon: Brain,
      },
      {
        label: "AI Director Chat",
        href: "/admin/ai/director",
        icon: MessageSquare,
        badge: "NEW",
      },
      {
        label: "AI Workforce",
        href: "/admin/ai/workforce",
        icon: Users,
      },
      {
        label: "Agent Builder",
        href: "/admin/ai/agent-builder",
        icon: Bot,
      },
      {
        label: "Countries & Markets",
        href: "/admin/ai/countries",
        icon: Building2,
      },
      {
        label: "Channels & Integrations",
        href: "/admin/ai/channels",
        icon: PlugZap,
      },
      {
        label: "Campaign Management",
        href: "/admin/ai/campaigns",
        icon: Megaphone,
      },
      {
        label: "Demo Management",
        href: "/admin/ai/demos",
        icon: Presentation,
      },
      {
        label: "Growth & Analytics",
        href: "/admin/ai/analytics",
        icon: TrendingUp,
      },
      {
        label: "Budgets & Usage",
        href: "/admin/ai/usage",
        icon: Cpu,
      },
      {
        label: "Approvals & Permissions",
        href: "/admin/ai/approvals",
        icon: ShieldCheck,
      },
      {
        label: "Activity Logs",
        href: "/admin/ai/logs",
        icon: FileSearch,
      },
      {
        label: "Lead Finder",
        href: "/admin/ai/lead-finder",
        icon: Target,
      },
      {
        label: "Lead Qualification",
        href: "/admin/ai/lead-qualification",
        icon: UserCheck,
      },
      {
        label: "AI Outreach",
        href: "/admin/ai/outreach",
        icon: Mail,
      },
      {
        label: "AI Automations",
        href: "/admin/ai/automations",
        icon: Workflow,
      },
      {
        label: "Existing AI Agents",
        href: "/admin/ai/agents",
        icon: Bot,
      },
    ],
  },


 /* ------------------------------------------------------ */
  /* External Partners*/
  /* ------------------------------------------------------ */

{
  title: "External Partners",
  items: [
    {
      label: "Dashboard",
      href: "/admin/partners",
      icon: LayoutDashboard,
    },
    {
      label: "All Partners",
      href: "/admin/partners/list",
      icon: Users,
    },
    {
      label: "Agreements",
      href: "/admin/partners/agreements",
      icon: FileText,
    },
    {
      label: "Commissions",
      href: "/admin/partners/commissions",
      icon: CircleDollarSign,
    },
    {
      label: "Payouts",
      href: "/admin/partners/payouts",
      icon: CreditCard,
    },
  ],
},


  /* ------------------------------------------------------ */
  /* Platform */
  /* ------------------------------------------------------ */

  {
    title: "Platform",

    items: [

      Organizations,

    ],
  },

  /* ------------------------------------------------------ */
  /* Subscription & Billing */
  /* ------------------------------------------------------ */

  {
    title: "Subscription & Billing",
    items: [
      {
        label: "Billing Dashboard",
        href: "/admin/billing-pricing",
        icon: LayoutDashboard,
      },
      {
        label: "Subscriptions",
        href: "/admin/subscriptions",
        icon: CreditCard,
      },
      {
        label: "Country Pricing",
        href: "/admin/billing-pricing/countries",
        icon: Building2,
      },
      {
        label: "Plans",
        href: "/admin/billing-pricing/plans",
        icon: Building2,
      },
      {
        label: "Coupons",
        href: "/admin/billing-pricing/promotions",
        icon: Building2,
      },
      
      {
        label: "Custom Customer Pricing",
        href: "/admin/billing-pricing/customers",
        icon: UserCog,
      },
      {
        label: "Payment Gateways",
        href: "/admin/billing-pricing/gateways",
        icon: PlugZap,
      },

      {
       label: "Trial Settings",
       href: "/admin/billing-pricing/trial-settings",
       icon: CreditCard,
      },
    ],
  },

  /* ------------------------------------------------------ */
  /* People */
  /* ------------------------------------------------------ */

  {
    title: "People",

    items: [

      Employees,

      Departments,

      Teams,

      Roles,

      Attendance,

      Payroll,

    ],
  },

  /* ------------------------------------------------------ */
  /* Sales */
  /* ------------------------------------------------------ */

  {
    title: "Sales",

    items: [
    Companies,
    Leads,
    DemoRequests,
    
  ],
  },
  /* ------------------------------------------------------ */
  /* Operations */
  /* ------------------------------------------------------ */

  {
    title: "Operations",

    items: [

      {
        label: "Vendors",
        href: "/admin/vendors",
        icon: Truck,
      },

      {
        label: "Fleet",
        href: "/admin/fleet",
        icon: Car,
      },

      {
        label: "Assets",
        href: "/admin/assets",
        icon: Package,
      },

      {
        label: "Warehouse",
        href: "/admin/warehouse",
        icon: Warehouse,
      },

      {
        label: "Inventory",
        href: "/admin/inventory",
        icon: Boxes,
      },

      {
        label: "Purchase Orders",
        href: "/admin/purchase-orders",
        icon: ShoppingCart,
      },

      {
        label: "Asset Maintenance",
        href: "/admin/asset-maintenance",
        icon: Wrench,
      },

    ],
  },

  /* ------------------------------------------------------ */
  /* Analytics */
  /* ------------------------------------------------------ */

  {
    title: "Analytics",

    items: [

      {
        label: "Revenue",
        href: "/admin/analytics/revenue",
        icon: BarChart3,
      },

      {
        label: "Customers",
        href: "/admin/analytics/customers",
        icon: Users,
      },

      {
        label: "Growth",
        href: "/admin/analytics/growth",
        icon: TrendingUp,
      },

      {
        label: "Reports",
        href: "/admin/reports",
        icon: PieChart,
      },

    ],
  },

  /* ------------------------------------------------------ */
  /* System */
  /* ------------------------------------------------------ */

  {
    title: "System",

    items: [

      {
        label: "Monitoring",
        href: "/admin/monitoring",
        icon: Activity,
      },

      {
        label: "Logs",
        href: "/admin/platform-logs",
        icon: ScrollText,
      },

      {
        label: "Activity Timeline",
        href: "/admin/activity",
        icon: History,
      },

      {
        label: "Database",
        href: "/admin/database",
        icon: Database,
      },

      {
        label: "API Keys",
        href: "/admin/api-keys",
        icon: KeyRound,
      },

      {
        label: "Webhooks",
        href: "/admin/webhooks",
        icon: Webhook,
      },

    ],
  },


  /* Settings */
  /* ------------------------------------------------------ */

  {
    title: "Settings",

    items: [

      {
        label: "General",
        href: "/admin/settings",
        icon: Settings,
      },

      {
        label: "Branding",
        href: "/admin/settings/branding",
        icon: Palette,
      },

      {
        label: "Email",
        href: "/admin/settings/email",
        icon: Mail,
      },

      {
        label: "Security",
        href: "/admin/settings/security",
        icon: Shield,
      },

      {
        label: "Integrations",
        href: "/admin/settings/integrations",
        icon: PlugZap,
      },

      {
        label: "Storage",
        href: "/admin/settings/storage",
        icon: HardDrive,
      },

      {
        label: "System",
        href: "/admin/settings/system",
        icon: Server,
      },

    ],
  },

]

/* ===========================================================
   PLATFORM MANAGER MENU
=========================================================== */

export const PLATFORM_MANAGER_MENU: AdminMenuSection[] = [

  /* ------------------------------------------------------ */
  /* Dashboard */
  /* ------------------------------------------------------ */

  {
    title: "Dashboard",

    items: [
      Dashboard,
    ],
  },

  /* ------------------------------------------------------ */
  /* Platform */
  /* ------------------------------------------------------ */

  {
    title: "Platform",

    items: [

      Organizations,

      Subscriptions,

      Plans,

    ],
  },

  /* ------------------------------------------------------ */
  /* People */
  /* ------------------------------------------------------ */

  {
    title: "People",

    items: [

      Employees,

      Departments,

      Teams,

      Roles,

      Attendance,

      Payroll,

    ],
  },

  /* ------------------------------------------------------ */
  /* Sales */
  /* ------------------------------------------------------ */

  {
    title: "Sales",

    items: [

      Companies,

      Leads,

      DemoRequests,

    ],
  },

  /* ------------------------------------------------------ */
  /* Operations */
  /* ------------------------------------------------------ */

  {
    title: "Operations",

    items: [

      {
        label: "Vendors",
        href: "/admin/vendors",
        icon: Truck,
      },

      {
        label: "Fleet",
        href: "/admin/fleet",
        icon: Car,
      },

      {
        label: "Assets",
        href: "/admin/assets",
        icon: Package,
      },

      {
        label: "Warehouse",
        href: "/admin/warehouse",
        icon: Warehouse,
      },

      {
        label: "Inventory",
        href: "/admin/inventory",
        icon: Boxes,
      },

      {
        label: "Purchase Orders",
        href: "/admin/purchase-orders",
        icon: ShoppingCart,
      },

      {
        label: "Asset Maintenance",
        href: "/admin/asset-maintenance",
        icon: Wrench,
      },

    ],
  },

  /* ------------------------------------------------------ */
  /* Analytics */
  /* ------------------------------------------------------ */

  {
    title: "Analytics",

    items: [

      {
        label: "Revenue",
        href: "/admin/analytics/revenue",
        icon: BarChart3,
      },

      {
        label: "Customers",
        href: "/admin/analytics/customers",
        icon: Users,
      },

      {
        label: "Growth",
        href: "/admin/analytics/growth",
        icon: TrendingUp,
      },

      {
        label: "Reports",
        href: "/admin/reports",
        icon: PieChart,
      },

    ],
  },

]

/* ===========================================================
   SALES MENU
=========================================================== */

export const SALES_MENU: AdminMenuSection[] = [

  {
    title: "Dashboard",

    items: [
      Dashboard,
    ],
  },

  {
    title: "Sales",

    items: [

      Companies,

      Leads,

      DemoRequests,

    ],
  },

  {
    title: "Marketing",

    items: [

      Campaigns,

      EmailCenter,

      Newsletter,

      Templates,

    ],
  },

]

/* ===========================================================
   MARKETING MENU
=========================================================== */

export const MARKETING_MENU: AdminMenuSection[] = [

  /* -------------------------------------------------------
     DASHBOARD
  ------------------------------------------------------- */

  {
    title: "",
    items: [
      {
        label: "Dashboard",
        href: "/admin/marketing/dashboard",
        icon: LayoutDashboard,
      },
    ],
  },


  /* -------------------------------------------------------
     DEMOS
  ------------------------------------------------------- */

  {
    title: "Demos",

    items: [

      {
        label: "My Demos",
        href: "/admin/marketing/demos",
        icon: MonitorPlay,
      },

      {
        label: "Demo Calendar",
        href: "/admin/marketing/calendar",
        icon: Presentation,
      },

      {
        label: "Follow-ups",
        href: "/admin/marketing/follow-ups",
        icon: Target,
      },

    ],
  },


  /* -------------------------------------------------------
     MARKETING
  ------------------------------------------------------- */

  {
    title: "Marketing",

    items: [

      {
        label: "Campaigns",
        href: "/admin/marketing/campaigns",
        icon: Megaphone,
      },

      {
        label: "Email Center",
        href: "/admin/marketing/email-center",
        icon: Mail,
      },

      {
        label: "Newsletter",
        href: "/admin/marketing/newsletter",
        icon: Mail,
      },

      {
        label: "Templates",
        href: "/admin/marketing/templates",
        icon: FileText,
      },

    ],
  },


  /* -------------------------------------------------------
     COMMUNICATION
  ------------------------------------------------------- */

  {
    title: "Communication",

    items: [

      {
        label: "SMS Queue",
        href: "/admin/marketing/sms-queue",
        icon: MessageSquare,
      },

      {
        label: "Email Queue",
        href: "/admin/marketing/email-queue",
        icon: Mail,
      },

    ],
  },


  /* -------------------------------------------------------
     REPORTS
  ------------------------------------------------------- */

  {
    title: "Reports",

    items: [

      {
        label: "Marketing Reports",
        href: "/admin/marketing/reports",
        icon: BarChart3,
      },

    ],
  },

]

/* ===========================================================
   ACCOUNTANT MENU
=========================================================== */

export const ACCOUNTANT_MENU: AdminMenuSection[] = [

  {
    title: "Dashboard",

    items: [
      Dashboard,
    ],
  },

  {
    title: "Billing",

    items: [

      Subscriptions,

      Plans,

      Invoices,

      Transactions,

    ],
  },

  {
    title: "Payroll",

    items: [

      Payroll,

    ],
  },

  {
    title: "Reports",

    items: [

      {
        label: "Revenue Reports",
        href: "/admin/reports/revenue",
        icon: BarChart3,
      },

      {
        label: "Financial Reports",
        href: "/admin/reports/financial",
        icon: PieChart,
      },

      {
        label: "Invoices",
        href: "/admin/reports/invoices",
        icon: Receipt,
      },

    ],
  },

]

/* ===========================================================
   SUPPORT MENU
=========================================================== */

export const SUPPORT_MENU: AdminMenuSection[] = [

  {
    title: "Dashboard",

    items: [
      Dashboard,
    ],
  },

  {
    title: "Organizations",

    items: [

      Organizations,

    ],
  },

  {
    title: "Support",

    items: [

      {
        label: "Tickets",
        href: "/admin/support",
        icon: LifeBuoy,
      },

      {
        label: "Knowledge Base",
        href: "/admin/knowledge",
        icon: BookOpen,
      },

      {
        label: "Announcements",
        href: "/admin/announcements",
        icon: Megaphone,
      },

    ],
  },

]

/* ===========================================================
   DATA ENTRY MENU ITEMS
=========================================================== */


const DataEntryLeads: AdminMenuItem = {
  label: "Leads",
  href: "/admin/data-entry",
  icon: Database,
}


export const DATA_ENTRY_MENU: AdminMenuSection[] = [
  {
    title: "",
    items: [
      {
        label: "Dashboard",
        href: "/admin/data-entry/dashboard",
        icon: LayoutDashboard,
      },
      {
        label: "Leads",
        href: "/admin/data-entry",
        icon: Database,
      },
      {
        label: "Reports",
        href: "/admin/data-entry/reports",
        icon: BarChart3,
      },
    ],
  },
]


/* ===========================================================
   CUSTOMER SUCCESS MENU
=========================================================== */

export const CUSTOMER_SUCCESS_MENU:
  AdminMenuSection[] = [

  {
    title: "Dashboard",

    items: [
      Dashboard,
    ],
  },

  {
    title: "Customers",

    items: [

      Organizations,

      Companies,

      Subscriptions,

    ],
  },

  {
    title: "Customer Success",

    items: [

      {
        label: "Support Tickets",
        href: "/admin/support",
        icon: LifeBuoy,
      },

      {
        label: "Knowledge Base",
        href: "/admin/knowledge",
        icon: BookOpen,
      },

      {
        label: "Announcements",
        href: "/admin/announcements",
        icon: Megaphone,
      },

    ],
  },

]

/* ===========================================================
   PLATFORM_SALES_MENU
=========================================================== */

export const PLATFORM_SALES_MENU: AdminMenuSection[] = [
  {
    title: "",
    items: [
      {
        label: "Dashboard",
        href: "/admin/sales/dashboard",
        icon: LayoutDashboard,
      },
      {
        label: "Leads",
        href: "/admin/sales/leads",
        icon: Target,
      },
      {
        label: "Outreach",
        href: "/admin/sales/outreach",
        icon: Send,
      },
      {
        label: "Demo Requests",
        href: "/admin/sales/demo-requests",
        icon: MonitorPlay,
      },
      {
        label: "Reports",
        href: "/admin/sales/reports",
        icon: BarChart3,
      },
    ],
  },
]

/* ===========================================================
   MENU BY ROLE
=========================================================== */

export const MENU_BY_ROLE: Record<
  AdminRole,
  AdminMenuSection[]
> = {

  [ROLE.SUPER_ADMIN]:
    SUPER_ADMIN_MENU,

  [ROLE.PLATFORM_MANAGER]:
    PLATFORM_MANAGER_MENU,

 [ROLE.PLATFORM_SALES]:
  PLATFORM_SALES_MENU,

  [ROLE.MARKETING]:
    MARKETING_MENU,

  [ROLE.FINANCE]:
    ACCOUNTANT_MENU,

  [ROLE.SUPPORT]:
    SUPPORT_MENU,

  [ROLE.DATA_ENTRY]:
    DATA_ENTRY_MENU,


  [ROLE.CUSTOMER_SUCCESS]:
    CUSTOMER_SUCCESS_MENU,

   
}