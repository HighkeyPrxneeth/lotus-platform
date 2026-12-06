// The design system's public entry: every shared component, hook and helper is imported from
// "@/design" through this file, so screens never reach into the component files directly.
export { cn } from "./cn";
export {
  ThemeProvider,
  useTheme,
  type ThemeChoice,
  type ResolvedTheme,
  type TextSize,
} from "./theme";
export { haptic, hapticsEnabled, setHapticsEnabled, type HapticKind } from "./haptics";

export { Badge, type BadgeProps, type Tone } from "./components/Badge";
export { Button, buttonClasses, type ButtonProps } from "./components/Button";
export { Callout } from "./components/Callout";
export { Card, CardBody, CardFooter, CardHeader } from "./components/Card";
export { Checkbox } from "./components/Checkbox";
export {
  CustodyTrail,
  type CustodyStage,
  type CustodyStep,
  type LegState,
} from "./components/CustodyTrail";
export { DataTable, type Column } from "./components/DataTable";
export { Dialog, DialogClose, DialogContent, DialogTrigger } from "./components/Dialog";
export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/DropdownMenu";
export { EmptyState } from "./components/EmptyState";
export { Field, useFieldControl } from "./components/Field";
export { Hash, copyText, middleTruncate } from "./components/Hash";
export { IconButton } from "./components/IconButton";
export { Input } from "./components/Input";
export { Kbd } from "./components/Kbd";
export { LiveDot, type LiveState } from "./components/LiveDot";
export { Logo, LogoMark } from "./components/Logo";
export { PageHeader } from "./components/PageHeader";
export { PasswordInput } from "./components/PasswordInput";
export { QRCode } from "./components/QRCode";
export { QrScanner } from "./components/QrScanner";
export { Section } from "./components/Section";
export { Select, type SelectOption } from "./components/Select";
export { Sheet, SheetClose, SheetContent, SheetTrigger } from "./components/Sheet";
export { Skeleton } from "./components/Skeleton";
export { Spinner } from "./components/Spinner";
export { Stat } from "./components/Stat";
export { StatusPill } from "./components/StatusPill";
export { Switch } from "./components/Switch";
export { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/Tabs";
export { Textarea } from "./components/Textarea";
export { ThemeSegmented, ThemeToggle } from "./components/ThemeToggle";
export { Toaster, toast } from "./components/Toast";
export { Tooltip, TooltipProvider } from "./components/Tooltip";
