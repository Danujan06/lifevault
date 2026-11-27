import {
  BadgeCheck,
  Car,
  FileText,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  ReceiptText,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

/** Shared by the browser and the server (no server-only imports here). */
export const CATEGORIES = ["IDENTITY", "TAX", "INSURANCE", "VEHICLE", "PROPERTY", "BANKING", "EDUCATION", "MEDICAL", "OTHER"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_META: Record<Category, { label: string; icon: LucideIcon; hint: string }> = {
  IDENTITY: { label: "Identity", icon: BadgeCheck, hint: "NIC, passport, driving licence" },
  TAX: { label: "Tax", icon: ReceiptText, hint: "TIN, tax files" },
  INSURANCE: { label: "Insurance", icon: ShieldCheck, hint: "Life, health, vehicle, home policies" },
  VEHICLE: { label: "Vehicle", icon: Car, hint: "Registration, revenue licence, emission test" },
  PROPERTY: { label: "Property", icon: Home, hint: "Deeds, rates, lease" },
  BANKING: { label: "Banking", icon: Landmark, hint: "Accounts, cards (last 4 only), loans" },
  EDUCATION: { label: "Education", icon: GraduationCap, hint: "Certificates, transcripts" },
  MEDICAL: { label: "Medical", icon: HeartPulse, hint: "Records, prescriptions, blood group" },
  OTHER: { label: "Other", icon: FileText, hint: "Anything else" },
};

/** Common labels offered as suggestions when adding a secure field. */
export const FIELD_SUGGESTIONS = [
  "NIC No.",
  "Passport No.",
  "Licence No.",
  "TIN",
  "Policy No.",
  "Account No.",
  "Card (last 4 digits)",
  "Vehicle No.",
  "Member ID",
  "Customer ID",
  "Reference No.",
];
