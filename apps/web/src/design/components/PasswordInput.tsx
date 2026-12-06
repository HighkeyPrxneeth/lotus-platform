// A password field with an eye button that shows or hides what was typed.
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { cn } from "../cn";
import { Input, type InputProps } from "./Input";

/** Password or passphrase input with a show/hide toggle. */
export function PasswordInput({ className, ...props }: Omit<InputProps, "type" | "leadingIcon">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative min-w-0">
      <Input {...props} type={visible ? "text" : "password"} className={cn("pr-10", className)} />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-md text-fg-subtle hover:text-fg [&_svg]:size-4"
      >
        {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
      </button>
    </div>
  );
}
