import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Loader2 } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium tracking-tight transition-[color,background-color,border-color,box-shadow,filter,opacity] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-gradient-to-br from-primary to-violet-600 text-primary-foreground shadow-sm hover:brightness-110 glow-primary-sm",
        destructive: "bg-gradient-to-br from-destructive to-rose-600 text-destructive-foreground shadow-sm hover:brightness-110 shadow-[0_0_18px_-6px_hsl(var(--destructive)/0.7)]",
        outline: "border border-border bg-card/50 backdrop-blur-sm hover:border-primary/40 hover:bg-foreground/[0.04] hover:shadow-[0_0_18px_-8px_hsl(var(--primary)/0.6)]",
        secondary: "bg-secondary text-secondary-foreground hover:bg-muted",
        ghost: "hover:bg-foreground/[0.06] hover:text-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        primary: "bg-gradient-to-br from-primary to-violet-600 text-primary-foreground font-semibold shadow-sm hover:brightness-110 glow-primary-sm",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-lg px-3 text-xs",
        lg: "h-10 rounded-xl px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** แสดง spinner นำหน้า + คงป้ายเดิม + กันกดซ้ำ (MUST: loading button คงป้าย ไม่สลับข้อความ) */
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    // asChild ใช้ Slot ที่รับลูกเดียว — ไม่แทรก spinner (เลี่ยง error); ปุ่มปกติแทรก spinner ได้
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {asChild ? (
          children
        ) : (
          <>
            {loading && <Loader2 className="animate-spin" aria-hidden />}
            {children}
          </>
        )}
      </Comp>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
