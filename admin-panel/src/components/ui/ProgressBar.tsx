type ProgressBarProps = {
  /** 0 to 100. */
  value: number;
  /**
   * Name read by screen readers. Leave it out when the text beside the bar
   * already says the same thing, as it does everywhere in the design.
   */
  label?: string;
};

export function ProgressBar({ value, label }: ProgressBarProps) {
  const percent = Math.min(100, Math.max(0, value));
  const fill = (
    <span className="progress__fill" style={{ width: `${percent}%` }} />
  );

  if (!label) {
    return (
      <div className="progress" aria-hidden="true">
        {fill}
      </div>
    );
  }

  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      {fill}
    </div>
  );
}
