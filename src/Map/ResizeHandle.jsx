import { useRef } from "react";

const ResizeHandle = ({
  onResize,
  containerRef,
  orientation = "vertical", // "vertical" divides left/right; "horizontal" divides top/bottom
  minPercent = 22,
  maxPercent = 55,
  defaultPercent = null,
  ariaLabel = "Resize panel",
}) => {
  const isDragging = useRef(false);
  const isHorizontal = orientation === "horizontal";

  const handleMouseDown = (e) => {
    e.preventDefault();
    isDragging.current = true;
    document.body.style.cursor = isHorizontal ? "row-resize" : "col-resize";
    document.body.style.userSelect = "none";

    const handleMouseMove = (moveEvent) => {
      if (!isDragging.current || !containerRef?.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const rawPercent = isHorizontal
        ? ((moveEvent.clientY - rect.top) / rect.height) * 100
        : ((moveEvent.clientX - rect.left) / rect.width) * 100;

      const clamped = Math.min(maxPercent, Math.max(minPercent, rawPercent));
      onResize(clamped);
    };

    const handleMouseUp = () => {
      isDragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  const handleDoubleClick = () => {
    if (typeof defaultPercent === "number") {
      onResize(defaultPercent);
    }
  };

  return (
    <div
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDoubleClick}
      role="separator"
      aria-orientation={orientation}
      aria-label={ariaLabel}
      title={
        typeof defaultPercent === "number"
          ? "Drag to resize (double-click to reset)"
          : "Drag to resize"
      }
      className={
        isHorizontal
          ? "hidden md:flex h-1.5 w-full cursor-row-resize bg-gray-200/80 hover:bg-[#004445]/25 active:bg-[#004445]/35 transition-colors items-center justify-center group shrink-0 z-20"
          : "hidden md:flex w-1.5 h-full cursor-col-resize bg-gray-200/80 hover:bg-[#004445]/25 active:bg-[#004445]/35 transition-colors items-center justify-center group shrink-0 z-20"
      }
    >
      <div
        className={
          isHorizontal
            ? "h-0.5 w-10 bg-gray-400/70 group-hover:bg-[#004445] rounded-full transition-colors"
            : "w-0.5 h-10 bg-gray-400/70 group-hover:bg-[#004445] rounded-full transition-colors"
        }
      />
    </div>
  );
};

export default ResizeHandle;
