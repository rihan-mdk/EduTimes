import React, { useEffect, useState } from "react";
import { MorphingInfinity } from "./ui/morphing-infinity";

export default function SplashScreen({ onDone }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setVisible(false), 1800);
    const doneTimer = setTimeout(() => onDone && onDone(), 2200);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-white overflow-hidden"
      style={{
        opacity: visible ? 1 : 0,
        transition: "opacity 0.4s ease-in-out",
        pointerEvents: visible ? "all" : "none",
      }}
    >
      <div className="flex flex-col items-center justify-center select-none text-center px-6">
        <MorphingInfinity className="w-16 h-16 text-slate-900" />
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          Edu Times
        </h1>
        <p className="mt-1.5 text-sm font-medium text-slate-500">
          Please wait...
        </p>
      </div>
    </div>
  );
}
