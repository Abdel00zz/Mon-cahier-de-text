import * as React from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useHapticFeedback } from "@/hooks/useHapticFeedback";
import { Button } from "./button";

export interface AnimatedTrashButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label?: string;
  variant?: "destructive" | "ghost" | "outline" | "icon";
  size?: "sm" | "md" | "lg";
  iconOnly?: boolean;
  onAction?: () => void | Promise<void>;
}

export const AnimatedTrashButton = React.forwardRef<
  HTMLButtonElement,
  AnimatedTrashButtonProps
>(
  (
    {
      label,
      variant,
      size = "md",
      iconOnly = !label,
      onAction,
      onClick,
      disabled,
      className,
      children,
      ...props
    },
    ref
  ) => {
    const { impact } = useHapticFeedback();
    const resolvedVariant = variant ?? (iconOnly ? "icon" : "destructive");
    const buttonVariant =
      resolvedVariant === "icon"
        ? "ghost"
        : resolvedVariant === "outline"
          ? "outline"
          : resolvedVariant === "ghost"
            ? "ghost"
            : "destructive";
    const buttonSize = iconOnly ? "icon" : size === "sm" ? "sm" : size === "lg" ? "lg" : "default";
    const text = label ?? (typeof children === "string" ? children : undefined);

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (disabled) return;
      impact("medium");
      onClick?.(e);
      if (onAction) void onAction();
    };

    return (
      <Button
        ref={ref}
        type="button"
        variant={buttonVariant}
        size={buttonSize}
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          resolvedVariant !== "destructive" &&
            "text-destructive hover:bg-destructive/10 hover:text-destructive",
          className
        )}
        {...props}
      >
        <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        {!iconOnly && text && <span>{text}</span>}
        {!iconOnly && !text && children}
      </Button>
    );
  }
);
AnimatedTrashButton.displayName = "AnimatedTrashButton";
