[![When the Mountain Calls](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/zuoyifeng/makefun-mountain-calls/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/zuoyifeng/makefun-mountain-calls/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

# When the Mountain Calls

一座九区相连的 ASCII roguelike。同一个种子只派一个任务：取回圣物、破除诅咒，或赶走山兽。符文里有一条真线索。铁门要钥匙，裂隙和急流要绳，黑暗要灯。折返时走过的山道会裂开、变暗，或冒出新的看守。死亡结束这一局，并写明死因。

## 操作

方向键、WASD 或 HJKL 走一步。`e` 吃干粮。撞上敌人后：`A` 攻击，`B` 格挡，`F` 佯攻，`I` 投石或进食，`R` 撤退。预告已经写在选项旁边，五条路的结果不一样。任务做完，回到 1 区的出口 `X`。

## 本地

```
node serve.ts
```

浏览器打开 http://localhost:8080 。截图用的四个场面：

- `?shot=cover&seed=11` 真线索、封印和身上的装备
- `?shot=encounter&seed=11` 普通遭遇的五个选择
- `?shot=return&seed=11` 折返后变了的山道
- `?shot=end&seed=11` 死亡结局

生成交卷文件：

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## 许可

MIT，见 LICENSE。画面是原创 ASCII，没有第三方素材。
