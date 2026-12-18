import React, {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOptionItem {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

export interface SelectProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    "onChange" | "value" | "defaultValue"
  > {
  value?: string | number | readonly string[];
  defaultValue?: string | number;
  onChange?: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  required?: boolean;
  name?: string;
  children?: React.ReactNode;
  placeholder?: string;
  icon?: React.ReactNode;
}

function nodeToText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(nodeToText).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return nodeToText(node.props.children);
  }
  return "";
}

function extractOptions(
  children: React.ReactNode,
  group?: string
): SelectOptionItem[] {
  const items: SelectOptionItem[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;

    if (child.type === Fragment) {
      const fragProps = child.props as { children?: React.ReactNode };
      items.push(...extractOptions(fragProps.children, group));
      return;
    }

    if (child.type === "optgroup") {
      const ogProps = child.props as {
        label?: string;
        children?: React.ReactNode;
      };
      items.push(...extractOptions(ogProps.children, ogProps.label));
      return;
    }

    if (child.type === "option") {
      const optProps = child.props as {
        value?: string | number;
        disabled?: boolean;
        children?: React.ReactNode;
      };
      const label = nodeToText(optProps.children);
      const val =
        optProps.value !== undefined ? String(optProps.value) : label;
      items.push({
        value: val,
        label,
        disabled: Boolean(optProps.disabled),
        group,
      });
    }
  });
  return items;
}

export function Select({
  value,
  defaultValue,
  onChange,
  required,
  disabled,
  name,
  className = "",
  children,
  placeholder,
  icon,
  id,
  "aria-label": ariaLabel,
  ...rest
}: SelectProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const listboxId = `${triggerId}-listbox`;

  const options = useMemo(() => extractOptions(children), [children]);

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() =>
    defaultValue !== undefined ? String(defaultValue) : options[0]?.value ?? ""
  );

  const currentValue = isControlled
    ? Array.isArray(value)
      ? String(value[0] ?? "")
      : String(value ?? "")
    : internalValue;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === currentValue) ?? options[0],
    [options, currentValue]
  );

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
    maxHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isPill = className.includes("rounded-full");

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      140,
      Math.min(280, openUpward ? spaceAbove : spaceBelow)
    );
    const width = Math.max(rect.width, 160);
    const isRtl = document.documentElement.dir === "rtl";
    let left = isRtl ? rect.right - width : rect.left;
    if (left + width > viewportW - 8) {
      left = Math.max(8, viewportW - width - 8);
    }
    if (left < 8) left = 8;

    setCoords({
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      left,
      width,
      openUpward,
      maxHeight,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const idx = options.findIndex((o) => o.value === currentValue);
    setActiveIndex(idx >= 0 ? idx : 0);

    function handleOutside(e: MouseEvent | TouchEvent) {
      const target = e.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleReposition() {
      updatePosition();
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside, { passive: true });
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    document.addEventListener("keydown", handleKey);

    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, options, currentValue, updatePosition]);

  function selectOption(opt: SelectOptionItem) {
    if (opt.disabled) return;
    if (!isControlled) {
      setInternalValue(opt.value);
    }
    if (onChange) {
      const syntheticEvent = {
        target: { value: opt.value, name: name ?? "" },
        currentTarget: { value: opt.value, name: name ?? "" },
      } as unknown as React.ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const dir = e.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((prev) => {
        if (options.length === 0) return -1;
        let next = (prev + dir + options.length) % options.length;
        let guard = 0;
        while (options[next]?.disabled && guard < options.length) {
          next = (next + dir + options.length) % options.length;
          guard++;
        }
        return next;
      });
    } else if (e.key === "Enter" || e.key === " ") {
      if (open && activeIndex >= 0 && options[activeIndex]) {
        e.preventDefault();
        selectOption(options[activeIndex]);
      }
    }
  }

  const displayLabel =
    selectedOption?.label || placeholder || (options[0]?.label ?? "");

  return (
    <>
      <div className={`relative inline-block ${className.includes("w-full") ? "w-full" : ""}`}>
        {required ? (
          <input
            tabIndex={-1}
            aria-hidden="true"
            required
            value={currentValue}
            onChange={() => {}}
            className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
          />
        ) : null}
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-label={ariaLabel}
          disabled={disabled}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          onKeyDown={handleTriggerKeyDown}
          data-open={open ? "true" : "false"}
          className={`hr-select-trigger flex w-full items-center justify-between gap-2.5 text-start ${
            isPill ? "rounded-full" : "rounded-xl"
          } ${className}`}
          {...rest}
        >
          {icon ? (
            <span className="shrink-0 text-slate-400">{icon}</span>
          ) : null}
          <span className="min-w-0 flex-1 truncate">
            {displayLabel}
          </span>
          <ChevronDown
            className={`hr-select-chevron h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
              open ? "rotate-180 text-orange-600" : ""
            }`}
          />
        </button>
      </div>

      {open && coords && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-labelledby={triggerId}
              dir={document.documentElement.dir || "ltr"}
              data-placement={coords.openUpward ? "top" : "bottom"}
              style={{
                position: "fixed",
                top: coords.openUpward ? undefined : coords.top,
                bottom: coords.openUpward
                  ? window.innerHeight - coords.top
                  : undefined,
                left: coords.left,
                minWidth: coords.width,
                maxWidth: "min(92vw, 420px)",
                maxHeight: coords.maxHeight,
              }}
              className="hr-dropdown-menu z-[90] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/98 p-1.5 shadow-2xl backdrop-blur-md"
            >
              {options.length === 0 ? (
                <div className="px-3 py-2.5 text-sm text-slate-400">
                  No options
                </div>
              ) : (
                options.map((opt, idx) => {
                  const isSelected = opt.value === currentValue;
                  const isActive = idx === activeIndex;
                  const prevGroup = idx > 0 ? options[idx - 1]?.group : undefined;
                  const showGroup = opt.group && opt.group !== prevGroup;

                  return (
                    <Fragment key={`${opt.value}-${idx}`}>
                      {showGroup ? (
                        <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          {opt.group}
                        </div>
                      ) : null}
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => selectOption(opt)}
                        className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm transition-colors duration-100 ${
                          opt.disabled
                            ? "cursor-not-allowed text-slate-300"
                            : isSelected
                              ? "bg-orange-50 font-semibold text-orange-700"
                              : isActive
                                ? "bg-slate-100/90 text-slate-900"
                                : "text-slate-700 hover:bg-orange-50/60 hover:text-slate-900"
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {opt.label}
                        </span>
                        {isSelected ? (
                          <Check className="h-4 w-4 shrink-0 text-orange-600" />
                        ) : null}
                      </button>
                    </Fragment>
                  );
                })
              )}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
