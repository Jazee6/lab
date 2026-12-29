import { Slider as SliderPrimitive } from '@base-ui/react/slider'
import { cn } from 'cn'

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  origin,
  ...props
}: SliderPrimitive.Root.Props & {
  /** Fill from this value rather than from `min`, for ranges with a neutral point. Horizontal, single thumb. */
  origin?: number
}) {
  const _values = Array.isArray(value)
    ? value
    : Array.isArray(defaultValue)
      ? defaultValue
      : [min, max]

  const share = (of: number) => (of - min) / (max - min)
  const [from, to] = [share(origin ?? min), share(_values[0] ?? min)].toSorted((a, b) => a - b)

  return (
    <SliderPrimitive.Root
      className={cn('data-horizontal:w-full data-vertical:h-full', className)}
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      thumbAlignment="edge"
      {...props}
    >
      <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="bg-input/90 relative grow overflow-hidden rounded-full select-none data-horizontal:h-2 data-horizontal:w-full data-vertical:h-full data-vertical:w-2"
        >
          {origin === undefined ? (
            <SliderPrimitive.Indicator
              data-slot="slider-range"
              className="bg-primary select-none data-horizontal:h-full data-vertical:w-full"
            />
          ) : (
            // The thumb (w-6) stays inside the track, so its centre travels the width less one thumb.
            <div
              data-slot="slider-range"
              className="bg-primary absolute h-full select-none"
              style={{
                insetInlineStart: `calc(0.75rem + (100% - 1.5rem) * ${from})`,
                width: `calc((100% - 1.5rem) * ${to! - from!})`,
              }}
            />
          )}
        </SliderPrimitive.Track>
        {Array.from({ length: _values.length }, (_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            className="hover:ring-ring/30 focus-visible:ring-ring/30 block h-4 w-6 shrink-0 rounded-full bg-white shadow-md ring-1 ring-black/10 transition-[color,box-shadow,background-color] select-none not-dark:bg-clip-padding hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 data-vertical:h-6 data-vertical:w-4"
          />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
