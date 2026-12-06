import * as React from "react";
import { cn } from "@/lib/utils";
import { formFieldVariants, type FormFieldVariantProps } from "./form-field";

export interface TextareaProps
  extends Omit<React.ComponentProps<"textarea">, "size">,
    FormFieldVariantProps {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, size, variant, ...props }, ref) => (
    <textarea
      className={cn(
        formFieldVariants({ size, variant }),
        "h-auto min-h-[88px] py-2.5",
        className
      )}
      ref={ref}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";

export { Textarea };
