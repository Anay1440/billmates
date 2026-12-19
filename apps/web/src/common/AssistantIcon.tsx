export function AssistantIcon({
  icon,
  className = "size-6 sm:size-7",
}: {
  icon: string;
  className?: string;
}) {
  return (
    <img
      src={`/assistants/${icon}.svg`}
      alt=""
      className={`${className} ${icon === "openai" ? "bm-invert-dark" : ""}`.trim()}
    />
  );
}
