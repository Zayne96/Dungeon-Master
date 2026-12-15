const paths = {
  die: "M12 1 22 6.5V17L12 23 2 17V6.5Z M12 1 5 16H19L12 1ZM2 6.5 8.6 8H15.4L22 6.5M2 17 5 16 12 23 19 16 22 17",
  book: "M12 6C10 4 5 3 2 4V19Q8 18 12 21Q16 18 22 19V4Q16 3 12 6V21 M5 8 9 9 M5 12 9 13 M15 9 19 8 M15 13 19 12",
  sound: "M3 9H7L12 4V20L7 15H3Z M16 8Q20 12 16 16 M19 5Q26 12 19 19",
  mute: "M3 9H7L12 4V20L7 15H3Z M16 9 22 15 M16 15 22 9",
  settings:
    "M12 2 14 5 18 4 19 8 22 10 21 14 19 16 18 20 14 19 12 22 10 19 6 20 5 16 2 14 2 10 5 8 6 4 10 5Z M16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0",
  door: "M3 21H21 M5 21V11Q5 6 12 2Q19 6 19 11V21 M8 21V11Q8 8 12 6Q16 8 16 11V21 M12 6V21 M14 15v1",
  bell: "M3 18Q6 15 6 11Q6 5 12 5Q18 5 18 11Q18 15 21 18Z M6 15H18 M10 20Q12 23 14 20 M12 2V5 M3 10 4 7 M21 10 20 7",
  water:
    "M2 10Q5 13 9 10Q12 7 15 10Q19 13 22 10 M2 15Q5 18 9 15Q12 12 15 15Q19 18 22 15 M3 20Q6 22 9 20Q12 17 15 20Q18 22 21 20 M12 1 14 4 12 7 10 4Z",
  eye: "M1 12Q12 -2 23 12Q12 26 1 12Z M16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0",
  talk: "M2 4H22V17H12L6 22 7 17H2Z M6 9H18 M6 13H13",
  scroll:
    "M6 3H20Q23 3 22 8H17 M17 18V6Q17 3 20 3 M6 3Q4 3 4 6V17 M2 17H14Q13 21 16 21H5Q2 21 2 17 M16 21Q17 21 17 18 M8 8H13 M8 12H12",
  key: "M13 11 3 21M5 19 8 22 M8 16 10 18 M22 7a5 5 0 1 0-10 0 5 5 0 1 0 10 0",
  back: "M9 5 2 12 9 19 M2 12H22",
  lantern: "M4 8H20L12 2Z M6 8 8 20H16L18 8M5 22H19M12 11 10 16 12 18 14 16Z",
  quill: "M2 22 16 8M6 18Q5 6 22 2L19 9 14 11 17 12Q13 18 6 18",
  send: "M3 3 22 12 3 21 7 12Z M7 12H21",
  next: "M9 5 16 12 9 19",
  close: "M5 5 19 19 M19 5 5 19",
  bag: "M8 3H16V8M4 10Q4 6 8 6H16Q20 6 20 10V21H4Z M4 12Q12 17 20 12M11 13V17H13V13",
  mic: "M9 5a3 3 0 1 1 6 0V12a3 3 0 1 1-6 0Z M5 11a7 7 0 0 0 14 0M12 18V22M9 22H15",
  person: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21Q4 14 12 14Q20 14 20 21Z",
};
export function Icon({ name, size = 21 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
