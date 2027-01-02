import { STAND_INS } from "../../../src/stand-ins.ts";

export function generateStaticParams() {
  const { channel, thread } = STAND_INS;
  return [{ path: [] }, { path: [channel] }, { path: [channel, thread] }];
}

export default function ChannelPage() {
  return null;
}
