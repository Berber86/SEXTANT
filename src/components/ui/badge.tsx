import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        outline: "text-foreground",
        green: "border-green-500/40 bg-green-500/15 text-green-400",
        yellow: "border-yellow-500/40 bg-yellow-500/15 text-yellow-400",
        red: "border-red-500/40 bg-red-500/15 text-red-400",
        amber: "border-amber-500/40 bg-amber-500/15 text-amber-300",
        cyan: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
