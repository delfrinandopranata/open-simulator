import 'dart:async';
import 'package:flutter/material.dart';
void main() => runApp(const MaterialApp(home: Home()));
class Home extends StatefulWidget { const Home({super.key}); @override State<Home> createState() => _Home(); }
class _Home extends State<Home> {
  int n = 0;
  @override void initState() {
    super.initState();
    void at(int s, void Function() f) => Timer(Duration(seconds: s), () { setState(() => n = s); f(); });
    at(2, () => print('P1 plain print'));
    at(3, () => debugPrint('P2 debugPrint'));
    at(4, () => throw StateError('P4 thrown in a timer'));
    at(5, () { Future<void>.error(Exception('P5 lost future')); });
    at(8, () => print('P8 done'));
  }
  @override Widget build(BuildContext context) => Scaffold(body: Column(children: [const SizedBox(height: 100), Text('Step $n'), Builder(builder: (_) { if (n == 6 || n == 5) throw StateError('P6 broken build'); return const Text('fine'); }), if (n >= 4) Row(children: [for (var i = 0; i < 9; i++) const SizedBox(width: 100, height: 10)])]));
}
