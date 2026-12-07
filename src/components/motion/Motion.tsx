"use client";

import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type HTMLMotionProps,
} from "framer-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { tweenWidth } from "./countFormat";
import { DURATIONS, EASE, SPRINGS } from "./presets";

export { DURATIONS, EASE, SPRINGS } from "./presets";
export type { SpringName } from "./presets";

/**
 * Shared page entrance. A CSS animation (not a framer `initial` state), so the static HTML is
 * never shipped invisible, and it runs again whenever the page subtree remounts on navigation.
 * Stilled by the global reduced-motion rule.
 */
export function PageEnter({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className ? `page-enter ${className}` : "page-enter"}>{children}</div>;
}

/**
 * Fades and lifts content in when it scrolls into view. Content is visible in the static HTML
 * (initial state applies only after hydration with JS), and reduced motion skips the transform.
 */
export function Reveal({
  children,
  delay = 0,
  className,
  as = "div",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: "div" | "li" | "section";
}) {
  const reduce = useReducedMotion();
  const Component = motion[as];
  return (
    <Component
      className={className}
      initial={reduce ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: DURATIONS.slow, delay, ease: EASE }}
    >
      {children}
    </Component>
  );
}

/** Staggered children for card grids. Use with <StaggerItem>. */
export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.ul
      className={className}
      initial={reduce ? false : "hidden"}
      whileInView="show"
      viewport={{ once: true, margin: "-60px" }}
      variants={{ show: { transition: { staggerChildren: 0.08 } } }}
    >
      {children}
    </motion.ul>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.li
      className={className}
      variants={{
        hidden: { opacity: 0, y: 22 },
        show: { opacity: 1, y: 0, transition: SPRINGS.gentle },
      }}
    >
      {children}
    </motion.li>
  );
}

/**
 * Counts up to `value` when it first appears and tweens between later values. `tweenFormat`
 * formats the in-between frames (use a locked-unit formatter from `countFormat` so the unit and
 * decimals never change mid-tween); the box is sized in `ch` for the widest frame and digits are
 * tabular, so nothing around it shifts. Screen readers only ever get the final value.
 */
export function CountUp({
  value,
  format,
  tweenFormat,
  className,
  duration = DURATIONS.count,
}: {
  value: number;
  format: (value: number) => string;
  tweenFormat?: (value: number) => string;
  className?: string;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const current = useRef(0);
  const [display, setDisplay] = useState<number | null>(null);

  useEffect(() => {
    if (!inView || reduce) {
      current.current = value;
      return;
    }
    const controls = animate(current.current, value, {
      duration,
      ease: EASE,
      onUpdate: (latest) => {
        current.current = latest;
        setDisplay(latest);
      },
      onComplete: () => setDisplay(null),
    });
    return () => controls.stop();
  }, [value, inView, reduce, duration]);

  const frame = tweenFormat ?? format;
  const shown = inView && !reduce && display !== null ? frame(display) : format(value);
  return (
    <span ref={ref} className={className}>
      <span
        aria-hidden="true"
        className="inline-block text-left tabular-nums"
        style={{ minWidth: `${tweenWidth(value, frame)}ch` }}
        data-testid="count-up"
      >
        {shown}
      </span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

/**
 * A gently magnetic wrapper: the child drifts a few pixels toward the pointer. Only for fine
 * pointers and when motion is allowed; transform-only.
 */
export function Magnetic({
  children,
  strength = 0.25,
  className,
  ...rest
}: { children: ReactNode; strength?: number } & HTMLMotionProps<"span">) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const x = useSpring(useMotionValue(0), SPRINGS.follow);
  const y = useSpring(useMotionValue(0), SPRINGS.follow);

  const onMove = (event: React.PointerEvent) => {
    if (reduce || event.pointerType !== "mouse" || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    x.set((event.clientX - rect.left - rect.width / 2) * strength);
    y.set((event.clientY - rect.top - rect.height / 2) * strength);
  };
  const reset = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.span
      ref={ref}
      className={className ?? "inline-flex"}
      style={{ x, y }}
      onPointerMove={onMove}
      onPointerLeave={reset}
      {...rest}
    >
      {children}
    </motion.span>
  );
}
