"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { TextButton } from "@/components/ui";

export type SignaturePadHandle = {
  /** The drawing as a PNG, or null when nothing is drawn. */
  picture: () => Promise<Blob | null>;
  clear: () => void;
};

type SignaturePadProps = {
  /** Read out to screen readers, for example "Hauler signature". */
  label: string;
  onChange?: (drawn: boolean) => void;
};

const HEIGHT = 140;

/** A box to sign in with a finger, or the mouse. */
export const SignaturePad = forwardRef<SignaturePadHandle, SignaturePadProps>(
  function SignaturePad({ label, onChange }, ref) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const last = useRef<{ x: number; y: number } | null>(null);
    const [drawn, setDrawn] = useState(false);

    // Sharp lines on every screen: the canvas has as many pixels as the
    // screen shows in that space.
    useEffect(() => {
      const element = canvas.current;
      if (!element) return;
      const scale = window.devicePixelRatio || 1;
      const width = element.clientWidth;
      element.width = Math.round(width * scale);
      element.height = Math.round(HEIGHT * scale);
      const context = element.getContext("2d");
      if (!context) return;
      context.scale(scale, scale);
      context.lineWidth = 2.4;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = "#14201b";
    }, []);

    function point(event: PointerEvent<HTMLCanvasElement>) {
      const box = event.currentTarget.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    }

    function start(event: PointerEvent<HTMLCanvasElement>) {
      event.currentTarget.setPointerCapture(event.pointerId);
      last.current = point(event);
      const context = event.currentTarget.getContext("2d");
      const at = last.current;
      // A tap leaves a dot.
      context?.beginPath();
      context?.arc(at.x, at.y, 1.2, 0, Math.PI * 2);
      context?.fill();
    }

    function move(event: PointerEvent<HTMLCanvasElement>) {
      const from = last.current;
      if (!from) return;
      const to = point(event);
      const context = event.currentTarget.getContext("2d");
      if (!context) return;
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
      last.current = to;
      if (!drawn) {
        setDrawn(true);
        onChange?.(true);
      }
    }

    function end() {
      last.current = null;
    }

    function clear() {
      const element = canvas.current;
      element?.getContext("2d")?.clearRect(0, 0, element.width, element.height);
      setDrawn(false);
      onChange?.(false);
    }

    useImperativeHandle(ref, () => ({
      picture: () =>
        new Promise((resolve) => {
          if (!drawn || !canvas.current) {
            resolve(null);
            return;
          }
          canvas.current.toBlob(resolve, "image/png");
        }),
      clear,
    }));

    return (
      <div className="stack gap-4">
        <canvas
          ref={canvas}
          className="signature-pad signature-canvas"
          style={{ height: HEIGHT }}
          role="img"
          aria-label={`${label}. Sign with a finger.`}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={end}
        />
        <div className="spread">
          <span className="muted" style={{ fontSize: 13 }}>
            {drawn ? "Signed." : "Sign here with a finger."}
          </span>
          {drawn && (
            <TextButton onClick={clear} aria-label={`Clear ${label}`}>
              Clear
            </TextButton>
          )}
        </div>
      </div>
    );
  },
);
