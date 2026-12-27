const ROWS = [
  [30, 70],
  [22, 45, 80],
  [26, 60],
  [20, 88, 52],
  [28, 38],
];

/** Stands where messages are about to appear, in their shape. */
export function LoadingMessages() {
  return (
    <div className="loading-messages" role="status">
      <span className="visually-hidden">Loading messages</span>
      {ROWS.map(([name, ...lines], index) => (
        <div key={index} className="loading-message" aria-hidden="true">
          <span className="avatar" />
          <div>
            <span style={{ width: `${name! * 4}px` }} />
            {lines.map((width) => (
              <span key={width} style={{ width: `${width}%` }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** For small places such as a list that opens over the page. */
export function Loading({ children = "Loading" }: { children?: string }) {
  return (
    <span className="loading-text">
      <span className="spinner" aria-hidden="true" />
      {children}
    </span>
  );
}
