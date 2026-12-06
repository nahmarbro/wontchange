    backgroundColor: bg,
    backgroundImage: extras?.background_url
      ? `linear-gradient(${colorWash}, ${colorWash}), url("${extras.background_url}")`
      : undefined,
    // Fit the uploaded GIF/photo to the full profile page only.
    // This keeps the background inside the profile area and avoids viewport-fixed zooming.
    backgroundSize: "100% 100%",
    backgroundRepeat: "no-repeat",
    backgroundPosition: "center",
    backgroundAttachment: "scroll",
  } as CSSProperties;
