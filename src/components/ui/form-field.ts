import { cva, type VariantProps } from 'class-variance-authority';

export const formFieldVariants = cva(
  [
    'flex w-full min-w-0 items-center rounded-md border border-input bg-background text-base sm:text-sm leading-normal text-foreground ring-offset-background',
    'transition-colors duration-150 motion-reduce:transition-none',
    'placeholder:text-muted-foreground',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
    'aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive',
    'disabled:cursor-not-allowed disabled:opacity-50',
  ].join(' '),
  {
    variants: {
      size: {
        default: 'min-h-11 px-3 py-2',
        sm: 'min-h-11 px-2.5 py-1.5 text-base sm:text-sm',
        lg: 'min-h-12 px-4 py-2.5 text-base',
      },
      variant: {
        default: '',
        filled: 'border-transparent bg-muted text-foreground',
        ghost: 'border-transparent bg-transparent hover:bg-accent text-foreground focus-visible:bg-background shadow-none',
      },
    },
    defaultVariants: {
      size: 'default',
      variant: 'default',
    },
  }
);

export type FormFieldVariantProps = VariantProps<typeof formFieldVariants>;
