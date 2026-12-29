import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
export default function App() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const at = (s, f) => setTimeout(() => { setN(s); f(); }, s * 1000);
    at(2, () => console.log('P1 plain log'));
    at(3, () => console.warn('P2 a warning'));
    at(4, () => console.error('P3 console error', new Error('inner')));
    at(5, () => { Promise.reject(new Error('P4 lost promise')); });
    at(6, () => { (async () => { null.items; })(); });
    at(7, () => { fetch('http://127.0.0.1:9/none'); });
    at(8, () => console.log('P8 done'));
  }, []);
  return <View style={{ marginTop: 100 }}><Text>Step {n}</Text></View>;
}
