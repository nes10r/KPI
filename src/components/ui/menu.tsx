import { DropdownMenu as DM, Popover as P, Tooltip as T } from "radix-ui";
import { Check } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

const panel = "z-50 rounded-lg border border-border bg-surface text-foreground shadow-pop outline-none data-[state=open]:animate-pop-in";

export const Menu = DM.Root;
export const MenuTrigger = DM.Trigger;
export const MenuGroup = DM.Group;

export function MenuContent({ className, align = "end", sideOffset = 4, ...p }: ComponentProps<typeof DM.Content>) {
  return (
    <DM.Portal>
      <DM.Content align={align} sideOffset={sideOffset} className={cn(panel, "min-w-[200px] p-1", className)} {...p} />
    </DM.Portal>
  );
}

export function MenuItem({ className, destructive, icon, children, ...p }: ComponentProps<typeof DM.Item> & { destructive?: boolean; icon?: ReactNode }) {
  return (
    <DM.Item
      className={cn(
        "flex h-8 cursor-default select-none items-center gap-2.5 rounded-md px-2 text-[13px] outline-none transition-colors duration-100",
        "data-[highlighted]:bg-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        destructive ? "text-destructive data-[highlighted]:bg-destructive-soft" : "[&_svg]:text-muted-foreground",
        className,
      )}
      {...p}
    >
      {icon}
      {children}
    </DM.Item>
  );
}

export function MenuCheckboxItem({ className, children, ...p }: ComponentProps<typeof DM.CheckboxItem>) {
  return (
    <DM.CheckboxItem
      className={cn("relative flex h-8 cursor-default select-none items-center rounded-md pl-8 pr-2 text-[13px] outline-none data-[highlighted]:bg-hover", className)}
      onSelect={(e) => e.preventDefault()}
      {...p}
    >
      <DM.ItemIndicator className="absolute left-2 inline-flex"><Check className="size-4" /></DM.ItemIndicator>
      {children}
    </DM.CheckboxItem>
  );
}

export function MenuRadioGroup(p: ComponentProps<typeof DM.RadioGroup>) {
  return <DM.RadioGroup {...p} />;
}
export function MenuRadioItem({ className, children, icon, ...p }: ComponentProps<typeof DM.RadioItem> & { icon?: ReactNode }) {
  return (
    <DM.RadioItem
      className={cn("relative flex h-8 cursor-default select-none items-center gap-2.5 rounded-md pl-2 pr-8 text-[13px] outline-none data-[highlighted]:bg-hover [&_svg]:size-4 [&_svg]:text-muted-foreground", className)}
      {...p}
    >
      {icon}
      {children}
      <DM.ItemIndicator className="absolute right-2 inline-flex"><Check className="!text-foreground" /></DM.ItemIndicator>
    </DM.RadioItem>
  );
}

export function MenuLabel({ className, ...p }: ComponentProps<typeof DM.Label>) {
  return <DM.Label className={cn("px-2 pb-1 pt-1.5 text-xs font-medium text-muted-foreground", className)} {...p} />;
}
export function MenuSeparator({ className, ...p }: ComponentProps<typeof DM.Separator>) {
  return <DM.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...p} />;
}

/* Popover */
export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverClose = P.Close;
export function PopoverContent({ className, align = "start", sideOffset = 4, ...p }: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content align={align} sideOffset={sideOffset} className={cn(panel, "p-3", className)} {...p} />
    </P.Portal>
  );
}

/* Tooltip */
export function Tip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  if (!content) return <>{children}</>;
  return (
    <T.Root delayDuration={300}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground data-[state=delayed-open]:animate-fade-in">
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
export const TooltipProvider = T.Provider;
