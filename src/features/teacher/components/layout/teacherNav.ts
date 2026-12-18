import {
  Award,
  BookOpen,
  Briefcase,
  Calculator,
  Calendar,
  CalendarClock,
  Clock,
  FolderOpen,
  Inbox,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  MessageCircle,
  Newspaper,
  Settings,
  User,
  Users,
  UsersRound,
  Video,
  Wallet,
} from "lucide-react";

import type { RoleNavConfig } from "@/features/shared/components/nav/roleNav";

/**
 * Teacher menu. Every tab of a hub page (`?tab=`) is now its own menu item,
 * grouped under a collapsible heading like the Admin sidebar. Tab keys are
 * unchanged, so old links and notification deep links still work.
 */
export const TEACHER_NAV_CONFIG: RoleNavConfig = {
  items: {
    home: { id: "home", label: "Home", href: "/teacher", exact: true, icon: LayoutDashboard },

    courses: {
      id: "courses",
      label: "My courses",
      href: "/teacher/courses",
      matches: ["/teacher/course-management"],
      icon: BookOpen,
    },
    vacancies: {
      id: "vacancies",
      label: "Vacancies",
      href: "/teacher/courses?tab=vacancies",
      matches: ["/teacher/vacancy"],
      icon: Briefcase,
    },
    groups: { id: "groups", label: "Group classes", href: "/teacher/group-classes", icon: UsersRound },

    classes: { id: "classes", label: "My classes", short: "Classes", href: "/teacher/my-classes", icon: ListChecks },
    students: { id: "students", label: "Students", href: "/teacher/my-classes?tab=students", icon: Users },
    homework: {
      id: "homework",
      label: "Homework",
      href: "/teacher/my-classes?tab=homework",
      matches: ["/teacher/hw-tests", "/teacher/homework"],
      icon: BookOpen,
    },
    resources: {
      id: "resources",
      label: "Resources",
      href: "/teacher/my-classes?tab=resources",
      matches: ["/teacher/resources"],
      icon: FolderOpen,
    },
    certificates: {
      id: "certificates",
      label: "Certificates",
      href: "/teacher/my-classes?tab=certificates",
      matches: ["/teacher/certificates"],
      icon: Award,
    },
    chat: {
      id: "chat",
      label: "Chat",
      href: "/teacher/my-classes?tab=chat",
      matches: ["/teacher/chat"],
      icon: MessageCircle,
    },

    enrollmentRequests: {
      id: "enrollmentRequests",
      label: "Enrollment requests",
      short: "Requests",
      href: "/teacher/requests",
      matches: ["/teacher/enrollments"],
      icon: Inbox,
    },
    demoRequests: {
      id: "demoRequests",
      label: "Demo requests",
      href: "/teacher/requests?tab=demos",
      matches: ["/teacher/demo"],
      icon: Video,
    },

    calendar: {
      id: "calendar",
      label: "Calendar",
      href: "/teacher/calendar",
      matches: ["/teacher/classes"],
      icon: Calendar,
    },
    availability: {
      id: "availability",
      label: "Availability",
      href: "/teacher/calendar?tab=availability",
      icon: Clock,
    },
    leaveReschedule: {
      id: "leaveReschedule",
      label: "Leave and Reschedule",
      href: "/teacher/reschedule",
      matches: ["/teacher/leave"],
      icon: CalendarClock,
    },

    earnings: { id: "earnings", label: "Earnings", href: "/teacher/earnings", icon: Wallet },
    bank: {
      id: "bank",
      label: "Bank account",
      href: "/teacher/earnings?tab=bank",
      matches: ["/teacher/bank-account"],
      icon: Landmark,
    },
    calculator: {
      id: "calculator",
      label: "Rate calculator",
      href: "/teacher/earnings?tab=calculator",
      matches: ["/teacher/rate-calculator"],
      icon: Calculator,
    },

    profile: {
      id: "profile",
      label: "Profile",
      href: "/teacher/account",
      matches: ["/teacher/profile"],
      icon: User,
    },
    settings: {
      id: "settings",
      label: "Settings",
      href: "/teacher/account?tab=settings",
      matches: ["/teacher/settings"],
      icon: Settings,
    },

    blogs: { id: "blogs", label: "Blogs", href: "/teacher/blogs", icon: Newspaper },
    help: { id: "help", label: "Help", href: "/teacher/complain", icon: LifeBuoy },
  },
  groups: [
    { ids: ["home"] },
    { label: "Courses", ids: ["courses", "vacancies"] },
    { label: "My classes", ids: ["classes", "groups", "students", "homework", "resources", "certificates", "chat"] },
    { label: "Requests", ids: ["enrollmentRequests", "demoRequests"] },
    { label: "Schedule", ids: ["calendar", "availability", "leaveReschedule"] },
    { label: "Earnings", ids: ["earnings", "bank", "calculator"] },
    { label: "Account", ids: ["profile", "settings"] },
    { ids: ["blogs", "help"] },
  ],
  bottomIds: ["home", "classes", "enrollmentRequests", "calendar"],
};
