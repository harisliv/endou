import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';
import { cn } from 'cn';
import { CheckIcon, ChevronDownIcon, SearchIcon } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { screenElement } from '@/lib/screen';

// A searchable dropdown in the same dress as `select.tsx`, with rows tall enough to tap.

const Combobox = ComboboxPrimitive.Root;
const ComboboxList = ComboboxPrimitive.List;
const ComboboxGroup = ComboboxPrimitive.Group;
const ComboboxCollection = ComboboxPrimitive.Collection;

function ComboboxTrigger({ className, children, ...props }: ComboboxPrimitive.Trigger.Props) {
  return (
    <ComboboxPrimitive.Trigger
      data-slot="combobox-trigger"
      className={cn(
        'flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent pr-2 pl-3 text-left text-sm outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:hover:bg-input/50',
        className,
      )}
      {...props}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <ChevronDownIcon className="pointer-events-none size-4 shrink-0 text-muted-foreground" />
    </ComboboxPrimitive.Trigger>
  );
}

/** The dropdown, as wide as its trigger, with the search box on top. */
function ComboboxContent({ search, children }: { search: string; children: ReactNode }) {
  const popup = useRef<HTMLDivElement>(null);
  return (
    <ComboboxPrimitive.Portal container={screenElement}>
      <ComboboxPrimitive.Positioner sideOffset={4} className="isolate z-50">
        <ComboboxPrimitive.Popup
          ref={popup}
          data-slot="combobox-content"
          // A tap opens the list without throwing up the phone's keyboard over it.
          initialFocus={(type) => (type === 'touch' ? popup.current : true)}
          className="flex max-h-[min(var(--available-height),420px)] w-(--anchor-width) origin-(--transform-origin) flex-col overflow-hidden rounded-lg bg-panel text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <div className="flex shrink-0 items-center gap-2 border-b border-white/10 px-3">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {/* 16 px, so iOS doesn't zoom the page when it takes focus. */}
            <ComboboxPrimitive.Input
              placeholder={search}
              aria-label={search}
              className="h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
          </div>
          {children}
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  );
}

function ComboboxEmpty({ children }: { children: ReactNode }) {
  return (
    <ComboboxPrimitive.Empty>
      <p className="m-0 px-3 py-3 text-sm text-muted-foreground">{children}</p>
    </ComboboxPrimitive.Empty>
  );
}

function ComboboxGroupLabel({ className, ...props }: ComboboxPrimitive.GroupLabel.Props) {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-label"
      className={cn('sticky top-0 z-10 bg-panel px-3 pt-2.5 pb-1 text-xs text-muted-foreground', className)}
      {...props}
    />
  );
}

/** A tickable row: a box on the left that fills when the item is selected. */
function ComboboxItem({ className, children, ...props }: ComboboxPrimitive.Item.Props) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={cn(
        'group/item flex min-h-11 w-full cursor-default items-center gap-3 px-3 py-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="flex size-5 shrink-0 items-center justify-center rounded-[6px] border border-white/30 group-data-[selected]/item:border-transparent group-data-[selected]/item:bg-swim group-data-[selected]/item:text-primary-foreground"
      >
        <ComboboxPrimitive.ItemIndicator>
          <CheckIcon className="size-3.5" />
        </ComboboxPrimitive.ItemIndicator>
      </span>
      {children}
    </ComboboxPrimitive.Item>
  );
}

export {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
};
