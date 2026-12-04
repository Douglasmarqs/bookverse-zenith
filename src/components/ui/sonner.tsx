import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group z-[250]"
      // Below the top bars, so a toast never sits on top of a button that
      // was just tapped (e.g. tapping the bookmark again to undo it).
      mobileOffset={{
        top: "calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 4.6rem)",
        bottom: "calc(var(--safe-bottom, 0px) + 5rem)",
      }}
      offset={{ top: "4.75rem", bottom: "5rem" }}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
