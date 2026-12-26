"use client";

import type { LucideIcon, LucideProps } from "lucide-react";
import {
  Archive, ArrowRightLeft, AtSign, BadgeCheck, Bell, Building2, Calendar, CalendarCheck, CalendarDays, CalendarX, Check, CircleAlert, CheckSquare, ChevronLeft, ChevronRight, Clock, Copy, CreditCard, Database, Download, Ellipsis, ExternalLink, Filter, GripVertical, History, Home, Inbox, Info, Kanban, KeyRound, LayoutDashboard, Link as LinkIcon, ListChecks, Lock, LogOut, Mail, MessageCircle, MessageSquare, Palette, Pencil, Phone, Plus, Receipt, Repeat, RotateCcw, Search, Send, Settings, Settings2, Shield, Sparkles, SquareCheck, SquareCheckBig, StickyNote, Tag, Trash2, TrendingUp, TriangleAlert, UserPlus, UserRound, Users, Wallet, Workflow, Wrench, Zap,
} from "lucide-react";
import { DynamicIcon, type IconName } from "lucide-react/dynamic";

// Ícone Lucide a partir do nome em kebab-case que vem dos manifestos (`icone: "kanban"`).
// Os mais usados entram no bundle; qualquer outro nome válido é carregado sob demanda.
const ESTATICOS: Record<string, LucideIcon> = {
  archive: Archive, "arrow-right-left": ArrowRightLeft, "at-sign": AtSign, "badge-check": BadgeCheck, bell: Bell, "building-2": Building2,
  calendar: Calendar, "calendar-check": CalendarCheck, "calendar-days": CalendarDays, "calendar-x": CalendarX, check: Check, "check-square": CheckSquare, "circle-alert": CircleAlert,
  "chevron-left": ChevronLeft, "chevron-right": ChevronRight, clock: Clock, copy: Copy, "credit-card": CreditCard, database: Database,
  download: Download, ellipsis: Ellipsis, "external-link": ExternalLink, filter: Filter, "grip-vertical": GripVertical, history: History,
  home: Home, inbox: Inbox, info: Info, kanban: Kanban, "key-round": KeyRound, "layout-dashboard": LayoutDashboard, link: LinkIcon,
  "list-checks": ListChecks, lock: Lock, "log-out": LogOut, mail: Mail, "message-circle": MessageCircle, "message-square": MessageSquare, palette: Palette, pencil: Pencil,
  phone: Phone, plus: Plus, receipt: Receipt, repeat: Repeat, "rotate-ccw": RotateCcw, search: Search, send: Send, settings: Settings,
  "settings-2": Settings2, shield: Shield, sparkles: Sparkles, "square-check": SquareCheck, "square-check-big": SquareCheckBig,
  "sticky-note": StickyNote, tag: Tag, "trash-2": Trash2, "trending-up": TrendingUp, "triangle-alert": TriangleAlert, "user-plus": UserPlus,
  "user-round": UserRound, users: Users, wallet: Wallet, workflow: Workflow, wrench: Wrench, zap: Zap,
};

export function Icone({ nome, ...props }: { nome: string } & LucideProps) {
  const Estatico = ESTATICOS[nome];
  if (Estatico) return <Estatico aria-hidden {...props} />;
  // `name` depois do spread: LucideProps herda o atributo SVG `name` (string) e venceria o nome do ícone
  return <DynamicIcon {...props} name={nome as IconName} aria-hidden fallback={() => <LayoutDashboard aria-hidden {...props} />} />;
}
