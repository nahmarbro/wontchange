import { describe, expect, it } from "vitest";
import { screenText, combine, casualText, SAFE } from "@/lib/moderation";
import { extractHashtags } from "@/lib/hashtags";

describe("safety screen", () => {
  it("allows kind, normal posts", () => {
    expect(screenText("New fit for the weekend! #ootd").allowed).toBe(true);
  });
  it("blocks child exploitation terms as critical", () => {
    const v = screenText("selling cp here");
    expect(v.allowed).toBe(false);
    expect(v.severity).toBe("critical");
    expect(v.categories).toContain("child_safety");
  });
  it("blocks racist slurs even when disguised", () => {
    expect(screenText("n1gg3r").categories).toContain("hate");
  });
  it("blocks sexist discrimination", () => {
    expect(screenText("women are inferior").allowed).toBe(false);
  });
  it("blocks bullying", () => {
    expect(screenText("just kys").categories).toContain("harassment");
    expect(screenText("k.y.s").allowed).toBe(false);
  });
  it("lets the casual word through everywhere, and never the slur or hate", () => {
    const chat = (t: string) => screenText(casualText(t)).allowed;
    for (const t of ["my nigga!", "what up niggas", "nah nigga that's crazy", "NIGGA what", "real nigga shit", "fuck this", "what the fuck", "holy shit bro", "bad bitch", "#nigga", "realniggafromphilly", "lets hang nigga", "niggas be crazy", "i hate niggas", "ihateniggas", "i hate these niggas"]) expect(chat(t)).toBe(true);
    for (const t of ["nigger", "n1gg3r", "you niggers", "kill all niggas", "i hate niggers", "i hate black niggas", "faggot", "nigga kys", "fuck you faggot", "send nudes nigga", "ihateniggers", "killallniggas", "kill_all_niggas", "hang all niggas", "niggas are animals", "niggas should die", "im going to kill you nigga"]) expect(chat(t)).toBe(false);
  });
  it("lets people talk about drugs and guns, but not sell them", () => {
    for (const t of ["rolling a blunt rn", "this weed got me gone", "new glock in the video", "going to the gun range", "percs and lean in every song", "selling my old jacket", "dm me for prices on the hoodie"]) expect(screenText(t).allowed).toBe(true);
    for (const t of ["selling weed", "hmu for percs", "dm me for some cheap xans", "gun for sale", "selling real glocks"]) expect(screenText(t)).toMatchObject({ allowed: false, categories: ["spam"] });
  });
  it("flags grooming questions", () => {
    expect(screenText("don't tell your parents, meet me alone").categories).toContain("child_safety");
  });
  it("combine keeps the worst verdict", () => {
    expect(combine(SAFE, screenText("cp")).severity).toBe("critical");
  });
});

describe("hashtags", () => {
  it("extracts unique lowercase tags", () => {
    expect(extractHashtags("Fit #OOTD #ootd #Street_Wear")).toEqual(["ootd", "street_wear"]);
  });
});
