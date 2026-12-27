import { PropsWithChildren } from 'react';
import { guestEvent } from './utils/guestRecord';
import { useDidShow, useLaunch } from '@tarojs/taro';
import { captureLaunchScene } from './utils/attribution';
import './app.scss';

function App({ children }: PropsWithChildren) {
  useLaunch((options) => {
    // 捕获扫码来源（海报二维码的场景值），登录时上报做获客归因
    captureLaunchScene(options);
  });
  useDidShow(() => guestEvent('day2'));

  return children;
}

export default App;
