import React from "react";
import { Composition } from "remotion";
import { LINK_PREVIEW, LinkPreview } from "./LinkPreview";
import { AUTH, AuthProxy, NOMIRROR, NoMirror, Streams, STREAMS, Tour, TOUR } from "./Videos";

const common = { fps: 30, width: 1920, height: 1080 } as const;

export const Root: React.FC = () => (
  <>
    <Composition id="Tour" component={Tour} durationInFrames={TOUR} {...common} />
    <Composition id="Streams" component={Streams} durationInFrames={STREAMS} {...common} />
    <Composition id="AuthProxy" component={AuthProxy} durationInFrames={AUTH} {...common} />
    <Composition id="NoMirror" component={NoMirror} durationInFrames={NOMIRROR} {...common} />
    <Composition id="LinkPreview" component={LinkPreview} durationInFrames={LINK_PREVIEW} fps={30} width={1600} height={840} />
  </>
);
