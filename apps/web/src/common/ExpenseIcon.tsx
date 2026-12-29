import {
  BedDouble,
  Bus,
  Car,
  Coffee,
  Dumbbell,
  Film,
  Fuel,
  House,
  Lightbulb,
  Music,
  PawPrint,
  Pill,
  Plane,
  ReceiptText,
  Ship,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  TrainFront,
  Utensils,
  Wifi,
  Droplets,
  Luggage,
  type LucideIcon,
} from "lucide-react";

// Match complete words after normalizing punctuation. Specific services win
// over broad terms like "shopping" or "travel" in the same description.
const rules: readonly [RegExp, LucideIcon][] = [
  [/\b(?:wi ?fi|internet|broadband|router|fibre|fiber|jiofiber|airfiber|hotspot|wlan)\b/, Wifi],
  [/\b(?:electricity|electric|power bill|utilities|bescom)\b/, Lightbulb],
  [/\bwater\b/, Droplets],
  [/\b(?:phone|mobile|recharge|sim card|data plan|airtel|jio)\b/, Smartphone],
  [/\b(?:housekeeping|cleaning)\b/, House],
  [/\b(?:petrol|diesel|fuel|gasoline|gas station)\b/, Fuel],
  [/\b(?:flights?|airfare|airlines?|indigo|air india)\b/, Plane],
  [/\b(?:trains?|railway|metro|irctc)\b/, TrainFront],
  [/\b(?:buses|bus|redbus|shuttle)\b/, Bus],
  [/\b(?:ferry|ferries|boat|cruise)\b/, Ship],
  [/\b(?:taxi|cab|uber|ola|rapido|auto|rickshaw|parking|toll|car|transport)\b/, Car],
  [/\b(?:rent|rental deposit|maintenance)\b/, House],
  [/\b(?:hotel|hostel|lodging|airbnb|resort|stay|accommodation)\b/, BedDouble],
  [/\b(?:coffee|cafe|tea|chai|latte|starbucks)\b/, Coffee],
  [
    /\b(?:groceries|grocery|supermarket|vegetables|fruits?|milk|blinkit|zepto|bigbasket|instamart)\b/,
    ShoppingCart,
  ],
  [
    /\b(?:food|dining|breakfast|brunch|lunch|dinner|meals?|snacks?|restaurant|domino|dominos|pizza|burgers?|biryani|zomato|swiggy|takeout)\b/,
    Utensils,
  ],
  [/\b(?:pharmacy|medicines?|medical|hospital|doctor|dentist|clinic)\b/, Pill],
  [/\b(?:gym|fitness|yoga|workout)\b/, Dumbbell],
  [/\b(?:pets?|veterinary|vet|dog|cat)\b/, PawPrint],
  [/\b(?:spotify|music|concert|karaoke)\b/, Music],
  [/\b(?:movies?|cinema|netflix|hotstar|entertainment|theatre|theater)\b/, Film],
  [/\b(?:shopping|clothes|shoes|amazon|flipkart|myntra)\b/, ShoppingBag],
  [/\b(?:travel|trip|vacation|holiday)\b/, Luggage],
];

function match(text: string) {
  const words = text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ");
  return rules.find(([pattern]) => pattern.test(words))?.[1];
}

export function suggestExpenseCategory(description: string) {
  const icon = match(description);
  if (!icon) return "General";
  if ([Utensils, Coffee].includes(icon)) return "Food & Dining";
  if ([Car, Bus, TrainFront, Fuel].includes(icon)) return "Transport";
  if ([Plane, Ship, Luggage].includes(icon)) return "Travel";
  if ([Film, Music].includes(icon)) return "Entertainment";
  if ([Wifi, Lightbulb, Smartphone, Droplets].includes(icon)) return "Utilities";
  if (icon === ShoppingCart) return "Groceries";
  if (icon === ShoppingBag) return "Shopping";
  if (icon === BedDouble) return "Lodging";
  return "General";
}

export function getExpenseIcon(description: string, category = "General") {
  return match(description) ?? match(category) ?? ReceiptText;
}

export function ExpenseIcon({
  description,
  category,
  compact = false,
}: {
  description: string;
  category?: string;
  compact?: boolean;
}) {
  const Icon = getExpenseIcon(description, category);
  return (
    <span
      aria-hidden="true"
      className={
        compact
          ? "inline-flex shrink-0 items-center text-[var(--bm-accent)]"
          : "grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--bm-accent-soft)] text-[var(--bm-accent)]"
      }
    >
      <Icon size={compact ? 17 : 19} strokeWidth={1.85} />
    </span>
  );
}
