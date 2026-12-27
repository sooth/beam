import React from "react";
import * as S from "./scenes";

// Each video = [scene, frames]; scenes cross-dissolve 10 frames (scenes.timeline).
export const [TourEl, TOUR] = S.timeline([[S.TourIntro, 150], [S.Detect, 226], [S.Handoff, 190], [S.Pick, 214], [S.Free, 212], [S.End, 120]]);
export const [StreamsEl, STREAMS] = S.timeline([[S.StreamsIntro, 130], [S.Ranked, 280], [S.Fallback, 220], [S.End, 115]]);
export const [AuthEl, AUTH] = S.timeline([[S.AuthIntro, 180], [S.Proxy, 276], [S.Casting, 198], [S.End, 115]]);
export const [NoMirrorEl, NOMIRROR] = S.timeline([[S.Contrast, 246], [S.MenuBar, 220], [S.Multitask, 190], [S.End, 115]]);

export const Tour: React.FC = () => <>{TourEl}</>;
export const Streams: React.FC = () => <>{StreamsEl}</>;
export const AuthProxy: React.FC = () => <>{AuthEl}</>;
export const NoMirror: React.FC = () => <>{NoMirrorEl}</>;
