"use client";

/**
 * The app's icons, from Hugeicons (MIT, stroke-rounded free set). Each export keeps the name
 * the app already used, so screens import from here instead of an icon library directly; swap a
 * drawing by changing one line below. Size them with Tailwind (size-4 etc.), like before.
 */
import { HugeiconsIcon, type HugeiconsProps, type IconSvgElement } from "@hugeicons/react";
import {
  Add01Icon,
  AddSquareIcon,
  AlarmClockIcon,
  AlarmClockOffIcon,
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowTurnBackwardIcon,
  Attachment01Icon,
  BankIcon,
  Calendar01Icon,
  Calendar03Icon,
  CalendarAdd01Icon,
  CalendarCheckIn01Icon,
  CalendarSetting01Icon,
  Camera01Icon,
  Cancel01Icon,
  CancelCircleIcon,
  Car01Icon,
  ChartColumnIcon,
  CheckListIcon,
  CheckmarkBadge01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Copy01Icon,
  CreditCardIcon,
  Delete02Icon,
  Download01Icon,
  FaceIdIcon,
  File01Icon,
  FileScanIcon,
  FlashIcon,
  HealthIcon,
  Home01Icon,
  InformationCircleIcon,
  Invoice03Icon,
  Key01Icon,
  LaptopIcon,
  Link01Icon,
  LinkSquare02Icon,
  Loading03Icon,
  Logout01Icon,
  Menu01Icon,
  Money03Icon,
  Moon02Icon,
  MoreHorizontalIcon,
  Mortarboard01Icon,
  NextIcon,
  Notification01Icon,
  NotificationOff01Icon,
  PackageOpenIcon,
  PencilEdit02Icon,
  PinIcon,
  PinOffIcon,
  Refresh01Icon,
  RefreshIcon,
  RepeatIcon,
  Search01Icon,
  SecurityBlockIcon,
  SentIcon,
  Settings02Icon,
  Share08Icon,
  Shield01Icon,
  ShoppingBag01Icon,
  SidebarLeft01Icon,
  SidebarRight01Icon,
  SmartPhone01Icon,
  SquareLock02Icon,
  StickyNote02Icon,
  Sun03Icon,
  Tick02Icon,
  Timer02Icon,
  Upload01Icon,
  ViewIcon,
  ViewOffIcon,
  Wrench01Icon,
} from "@hugeicons/core-free-icons";
import { forwardRef } from "react";

export type IconProps = Omit<HugeiconsProps, "icon" | "altIcon" | "ref">;
export type AppIcon = React.ForwardRefExoticComponent<IconProps & React.RefAttributes<SVGSVGElement>>;

function make(icon: IconSvgElement, name: string): AppIcon {
  const C = forwardRef<SVGSVGElement, IconProps>(function Icon(props, ref) {
    return <HugeiconsIcon ref={ref} icon={icon} strokeWidth={1.8} aria-hidden={props["aria-label"] ? undefined : true} {...props} />;
  });
  C.displayName = name;
  return C;
}

export const AlarmClock = make(AlarmClockIcon, "AlarmClock");
export const AlarmClockOff = make(AlarmClockOffIcon, "AlarmClockOff");
export const AlertTriangle = make(Alert02Icon, "AlertTriangle");
export const ArrowLeft = make(ArrowLeft01Icon, "ArrowLeft");
export const BadgeCheck = make(CheckmarkBadge01Icon, "BadgeCheck");
export const Banknote = make(Money03Icon, "Banknote");
export const Bell = make(Notification01Icon, "Bell");
export const BellOff = make(NotificationOff01Icon, "BellOff");
export const CalendarCheck = make(CalendarCheckIn01Icon, "CalendarCheck");
export const CalendarClock = make(Calendar03Icon, "CalendarClock");
export const CalendarDays = make(Calendar01Icon, "CalendarDays");
export const CalendarPlus = make(CalendarAdd01Icon, "CalendarPlus");
export const CalendarSync = make(CalendarSetting01Icon, "CalendarSync");
export const Camera = make(Camera01Icon, "Camera");
export const Car = make(Car01Icon, "Car");
export const ChartColumn = make(ChartColumnIcon, "ChartColumn");
export const Check = make(Tick02Icon, "Check");
export const ChevronLeft = make(ArrowLeft01Icon, "ChevronLeft");
export const ChevronRight = make(ArrowRight01Icon, "ChevronRight");
export const CircleCheckIcon = make(CheckmarkCircle02Icon, "CircleCheckIcon");
export const Clock = make(Clock01Icon, "Clock");
export const Copy = make(Copy01Icon, "Copy");
export const CreditCard = make(CreditCardIcon, "CreditCard");
export const Download = make(Download01Icon, "Download");
export const ExternalLink = make(LinkSquare02Icon, "ExternalLink");
export const Eye = make(ViewIcon, "Eye");
export const EyeOff = make(ViewOffIcon, "EyeOff");
export const FileText = make(File01Icon, "FileText");
export const GraduationCap = make(Mortarboard01Icon, "GraduationCap");
export const HeartPulse = make(HealthIcon, "HeartPulse");
export const Home = make(Home01Icon, "Home");
export const InfoIcon = make(InformationCircleIcon, "InfoIcon");
export const KeyRound = make(Key01Icon, "KeyRound");
export const Landmark = make(BankIcon, "Landmark");
export const Laptop = make(LaptopIcon, "Laptop");
export const Link2 = make(Link01Icon, "Link2");
export const ListTodo = make(CheckListIcon, "ListTodo");
export const Loader2 = make(Loading03Icon, "Loader2");
export const Loader2Icon = make(Loading03Icon, "Loader2Icon");
export const Lock = make(SquareLock02Icon, "Lock");
export const LogOut = make(Logout01Icon, "LogOut");
export const Menu = make(Menu01Icon, "Menu");
export const Moon = make(Moon02Icon, "Moon");
export const MoreHorizontal = make(MoreHorizontalIcon, "MoreHorizontal");
export const OctagonXIcon = make(CancelCircleIcon, "OctagonXIcon");
export const PackageOpen = make(PackageOpenIcon, "PackageOpen");
export const PanelLeftClose = make(SidebarLeft01Icon, "PanelLeftClose");
export const PanelLeftOpen = make(SidebarRight01Icon, "PanelLeftOpen");
export const Paperclip = make(Attachment01Icon, "Paperclip");
export const Pencil = make(PencilEdit02Icon, "Pencil");
export const Pin = make(PinIcon, "Pin");
export const PinOff = make(PinOffIcon, "PinOff");
export const Plus = make(Add01Icon, "Plus");
export const ReceiptText = make(Invoice03Icon, "ReceiptText");
export const RefreshCcw = make(RefreshIcon, "RefreshCcw");
export const RefreshCw = make(Refresh01Icon, "RefreshCw");
export const Repeat = make(RepeatIcon, "Repeat");
export const ScanFace = make(FaceIdIcon, "ScanFace");
export const ScanLine = make(FileScanIcon, "ScanLine");
export const Search = make(Search01Icon, "Search");
export const Send = make(SentIcon, "Send");
export const Settings = make(Settings02Icon, "Settings");
export const Share = make(Share08Icon, "Share");
export const Share2 = make(Share08Icon, "Share2");
export const ShieldCheck = make(Shield01Icon, "ShieldCheck");
export const ShieldOff = make(SecurityBlockIcon, "ShieldOff");
export const ShoppingBag = make(ShoppingBag01Icon, "ShoppingBag");
export const SkipForward = make(NextIcon, "SkipForward");
export const Smartphone = make(SmartPhone01Icon, "Smartphone");
export const SquarePlus = make(AddSquareIcon, "SquarePlus");
export const StickyNote = make(StickyNote02Icon, "StickyNote");
export const Sun = make(Sun03Icon, "Sun");
export const Timer = make(Timer02Icon, "Timer");
export const Trash2 = make(Delete02Icon, "Trash2");
export const TriangleAlertIcon = make(Alert02Icon, "TriangleAlertIcon");
export const Undo2 = make(ArrowTurnBackwardIcon, "Undo2");
export const Upload = make(Upload01Icon, "Upload");
export const Wrench = make(Wrench01Icon, "Wrench");
export const X = make(Cancel01Icon, "X");
export const XCircle = make(CancelCircleIcon, "XCircle");
export const XIcon = make(Cancel01Icon, "XIcon");
export const Zap = make(FlashIcon, "Zap");
