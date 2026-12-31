<div align="center">

# F1Lab · Formula one

**浏览器里的方程式赛车模拟器**

24 条赛道 · 6 种天气 · 5 种轮胎 · 240 Hz 四轮动力学

[快速开始](#快速开始) · [驾驶操作](#驾驶模式与动力回收) · [实机画面](#实机画面) · [遥测与回放](#遥测与交互) · [技术架构](#技术架构) · [开发与验证](#开发与验证) · [更新记录](#功能与进度)

</div>

[![斯帕手动发车。车尾视角下的行车线、车速表、轮胎状态和分段计时](outputs/2026-12-31_01_驾驶物理与线程重构/spa-manual.jpg)](outputs/2026-12-31_01_驾驶物理与线程重构/spa-manual.jpg)

你可以用键盘从斯帕的发车格起步，也可以让模拟车手逐圈试探刹车点和路肩。跑完后，打开行车回放，对比同一个弯两次出弯的车速和油门。

## 快速开始

需要支持 WebGL 2 的浏览器、Node.js `^20.19.0` 或 `>=22.12.0` 和 npm。仓库已包含赛车模型和赛道数据。

```sh
git clone https://github.com/MichaelJLx/F1Lab_VibeCoding.git
cd F1Lab_VibeCoding
npm ci
npm run dev
```

打开终端显示的地址，默认是 [http://127.0.0.1:5173](http://127.0.0.1:5173)。选站页显示后，浏览器可利用空闲时间预加载模拟器代码。点击赛道时并行加载该站数据、赛车和车手，加载期间锁定本次选择。生产版 RB22 模型经无损压缩约 9.36 MB，开发环境使用约 15.51 MB 的源模型。

| 想体验什么 | 如何出发 | 计时方式 |
| --- | --- | --- |
| **模拟车手** | 保持「模拟」，在顶栏设定飞驰圈数，点「发车」 | 从维修区出发，完成目标有效圈后自动回站。出站圈和进站圈单独显示 |
| **自己驾驶** | 待发车时在底栏选「手动」。按住空格，等红灯全灭，松开空格并按 W | 从发车格开始，起步反应计入首圈。完成目标有效圈后结束 |

**第一次试跑**建议选择斯帕、[晴天](#赛道工况)和[软胎](#轮胎与圈速)，在模拟模式下用「极限」跑 3 圈。展开「实时遥测」观察 1 号弯的制动，再到「圈速遥测 → 行车回放」选择同一弯段，对比最近两圈的最低车速和恢复全油门的位置。

## 驾驶模式与动力回收

### 键盘与发车

| 手动按键 | 操作 |
| --- | --- |
| `W` | 加速。倒车时先制动，停稳后切回前进 |
| `S` | 制动。停稳后持续按住 0.6 秒进入低速倒车 |
| `A / D` 或 `← / →` | 点按微调，按住逐步转向。从回正到满输入约需 0.80–1.16 秒，车速越高，可用转角越小。松键或反打时先快速回正 |
| `空格` | 按住分离离合器，松开接合。发车前遵守红灯程序 |
| `R` | 回到当前赛道路段并停车，保留能量、胎温和磨损，本圈无效 |
| `Esc` | 暂停。手动驾驶时切出窗口也会暂停并清空按键，点击顶栏继续 |

按住空格或底栏离合按钮后，预备 1 秒，五组红灯每秒亮一组。全亮后再随机等待 **0.1–3.5 秒**。提前松开会判抢跑，重新按住即可重试。可以提前按住 W，松离合后由玩家控制油门、制动和转向，变速箱自动换挡。

手动模式下，行车线只提供参考。行驶中如需切换驾驶模式，先重置赛车，再从底栏「平台模式」选择。切换赛道会清空本次计时与回放，保留天气类型和轮胎配方。

### 模拟车手如何学习

- **极限**会比较连续弯的入弯位置、弯心和出弯路线，结合弯组用时与出弯速度选线。斯帕的 19 个弯分成 8 组，车手会尝试不同的压肩幅度，压肩本身没有奖励。
- **稳健**降低目标速度，给油更缓，保留更多电量。手动圈、稳健圈和中途切换天气或轮胎的圈次不参与最快策略更新。
- **逐圈学习**按赛道、天气、胎型、磨损和 ERS 设置分别保存策略。失误会收窄下一次尝试的范围，圈速可能有波动。浏览器通过 IndexedDB 为每组设置保留最近 60 圈学习记录。

<details>
<summary>路线比较、进弯速度与失败后的调整</summary>

车手用相同的起始车况和赛道接触数据试跑各条候选路线。碰墙的路线直接淘汰。如果一条路线通过弯心更快，却让赛车在后续直道损失更多时间，车手会保留原路线。新方案预计节省不足 2 毫秒时，也优先沿用有效的原方案。

斯帕在同一组计时点比较预测和实跑表现。入弯速度相差至少 3 m/s 时，车手分开保存两种进弯条件的成绩，避免用出站后的慢速入弯评价连续飞驰圈。失误后缩小尝试幅度，连续三次干净通过后才重新考虑失败方案。

</details>

### 有效圈与事故处理

两种模式都按顺序通过分段计时点。倒车过线不会增加圈数。碰墙或四轮完全越过白线会使本圈无效，无效圈不占目标圈数。路肩能支撑车轮，仍须遵守[赛道边界规则](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_b_sporting_-_iss_07_-_2026-06-25.pdf#page=12)。

手动驾驶可以自行驶回，或按 `R` 复位。模拟车手在被障碍物阻挡或完全离开可行驶路面时自动复位。

<details>
<summary>动力回收、主动翼与直道模式</summary>

开启「ERS 消耗」后，电机按实际后轴转速和扭矩计量。可用电量窗口为 4 MJ，每圈基础回收上限为 8.5 MJ，过线只重置本圈回收额度。后轮完全抱死时停止回收。关闭消耗时保持满电，仍遵守发车和车速功率限制。发车格起步首次达到 50 km/h 后允许助力，常规电功率上限为 350 kW，290 km/h 后递减，345 km/h 归零。规则参考 [FIA 2026 技术规则第 19 版 C5.2](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_c_technical_-_iss_19_-_2026-06-25.pdf#page=65)。本模拟器在湿地和积水工况下分别把电机助力限制在常规值的 70% 和 50%，并保持主动翼关闭。这是低抓地调校，未模拟分站临时指令和超车特例。

内燃机按转速限制燃料能量流量，收油后增压逐步回落，再次给油时扭矩逐步恢复。八挡总传动比按公开转速、车速和模型后轮半径推算。具体样本、假设及复算方法见[标定依据](docs/sources.md)。

干地时主动翼按各站标牌所示的区间展开。斯帕出站圈在末弯后的 SLM ON 牌处开始展开，保持到跨过计时线。制动、维修区和无效圈的限制仍然生效。

</details>

## 实机画面

<table>
  <tr>
    <td width="50%" align="center">
      <a href="outputs/2026-12-31_06_首载转向与雨战水雾/spa-rain.jpg"><img src="outputs/2026-12-31_06_首载转向与雨战水雾/spa-rain.jpg" alt="斯帕大雨中的高速尾流，中央与两侧尾灯照亮轮胎及扩散器卷起的水雾"></a>
      <br><b>斯帕 · 雨天追车</b> · <a href="outputs/2026-12-31_06_首载转向与雨战水雾/spa-rain.mp4">五机位视频（15 秒）</a>
    </td>
    <td width="50%" align="center">
      <a href="outputs/2026-12-31_05_README雨天头盔视角/spa-helmet-rain.png"><img src="outputs/2026-12-31_05_README雨天头盔视角/spa-helmet-rain.png" alt="斯帕雨天，车手透过挂着水珠的头盔镜片望向维修区出口，右侧是车库，左侧是看台"></a>
      <br><b>斯帕 · 雨天头盔视角</b>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="outputs/2026-12-30_11_README实机截图/spa-raidillon.jpg"><img src="outputs/2026-12-30_11_README实机截图/spa-raidillon.jpg" alt="低机位迎拍赛车登上 Raidillon，后方可见山谷、林带和红黄路肩"></a>
      <br><b>斯帕 · Raidillon 坡顶</b>
    </td>
    <td width="50%" align="center">
      <a href="outputs/2026-12-30_11_README实机截图/spa-telemetry.jpg"><img src="outputs/2026-12-30_11_README实机截图/spa-telemetry.jpg" alt="斯帕高速行驶中的空气流场、前后轴下压力、四轮状态和最近 400 米车速与踏板曲线"></a>
      <br><b>270 km/h · 空气流场与实时遥测</b>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="outputs/2026-12-30_13_盔顶涂装与车轮动感/cockpit.jpg"><img src="outputs/2026-12-30_13_盔顶涂装与车轮动感/cockpit.jpg" alt="RB22 座舱、Halo 和白衣车手的头盔细节"></a>
      <br><b>座舱与车手</b>
    </td>
    <td width="50%" align="center">
      <a href="outputs/2026-12-30_13_盔顶涂装与车轮动感/spa-helmet.jpg"><img src="outputs/2026-12-30_13_盔顶涂装与车轮动感/spa-helmet.jpg" alt="斯帕以 288 km/h 行驶时的车手视野与前轮旋转效果"></a>
      <br><b>斯帕 · 288 km/h 头盔视角</b>
    </td>
  </tr>
</table>

点击图片查看浏览器实机原图。部分外景使用自定义机位。[斯帕加速与前轮特写视频](outputs/2026-12-30_13_盔顶涂装与车轮动感/spa-wheel-motion.mp4)按固定模拟步长逐帧录制，60 fps 是视频帧率。[查看盔顶俯视图](outputs/2026-12-30_13_盔顶涂装与车轮动感/helmet-top.jpg)

## 遥测与交互

| 在哪里看 | 可以比较什么 |
| --- | --- |
| 屏幕下方「实时遥测」 | 最近 400 米的车速、油门、制动、气动和底盘变化，可对比上一飞驰圈的相同位置 |
| 底栏「轮胎管理」 | 四轮各自的磨损、胎压和胎温。点击单位切换 PSI、BAR、kPa，悬停查看胎体温度 |
| 底栏[「空力与行车线」](#空气动力学) | 烟流、压力系数 Cp、前后轴下压力、阻力及效率。关闭行车线只隐藏显示 |
| 底栏「圈速榜」 | 本次驾驶的圈速、分段成绩、最快圈和理论最快圈 |
| 底栏「行车回放」 | 完成首个有效圈后出现。打开时暂停驾驶，可选完整圈或弯段，播放或拖动进度条 |

**回放保留最近两个有效圈**，按记录的赛车姿态、悬挂、轮速与踏板数据重建画面，雨滴等渲染粒子不逐帧保存。初始采样率为 30 Hz，单圈达到 6,144 帧时降低采样率。重置或换站前请先看完回放。

顶栏可切换头盔、车载、车尾和转播视角。头盔视角下按住鼠标左键拖动可转头，松开保持视线，双击画布回正。

<details>
<summary>跟车镜头、车手动作和座舱仪表</summary>

[车尾镜头](src/scene/camera/ChaseMount.ts)的位置和瞄准点都随车辆姿态更新，手动旋转或缩放后保持相对车身的取景。发车格待发时略微抬高视线，起步后平滑收回。

T-Cam 保留原模型材质与涂装，车载镜头从当前模型提取位置并隐藏自身支架。头盔机位固定在随悬挂运动的座舱眼位，每帧同步读取底盘位置与朝向。视场角为垂直 70°，发车格待发时视线抬向灯架，起步后逐渐回到前方路面。头盔视野保留眉沿、脸颊衬垫和 Halo 遮挡。

行驶时，动态模糊根据相机位移、转动和景物深度计算，模拟曝光时间随车速逐渐增加。头盔与车载视角下，近处路面和两侧护栏的拖影更明显，座舱与仪表不叠加赛道运动拖影，雨天仍受镜片水膜影响。停车、暂停和切换机位时清除运动量。

常规视图在 ACES 色调映射后进行轻量色彩调整与镜头边缘衰减。车载镜头带轻微广角畸变，头盔模式将面罩近似为内外表面局部平行的薄片，模拟光线穿过面罩后的微小横移，保留上缘防眩和微弱天光反射。镜面擦拭细纹、浮尘和局部残留污痕随入射光变化，亮部在镜片上产生轻微散射。正前方的痕迹较淡，两侧更明显。两侧视野开放，仅在眉沿与脸颊处柔和遮挡。龙门架的五组双红灯使用遮光罩、弧面透镜与交错排列的 LED 灯珠。近处可见灯芯和反光杯，远处按像素覆盖范围合并灯珠亮度。

转头范围按当前座舱调校为左右约 55°、抬头 18°、低头 30°。侧转时收紧俯仰，总限位包含入弯自动转头。车型机位配置见 `vehicles/rb22/rig/cameras.json`，输入限位与阻尼见 `src/scene/camera/HelmetLook.ts`。

方向盘屏幕以 20 Hz 刷新遥测，顶部 ERS 电量条实时联动，原模型的静态 KERS 覆盖条已隐藏。下部五个旋钮使用哑光深色表面与独立紧凑刻度盘，保留功能标识及方向盘转动绑定。刻度纹理仅在加载时生成。

[车手转向与拨片动作对照](outputs/2026-12-30_10_车手联动与平台优化/车手与隧道实测.html)

</details>

## 赛道工况

在顶栏切换天气，悬停可查看风向和等效水膜厚度。换站或切换天气会重新抽取初始风场。箭头指向风吹去的方向，地图上方为 0°，顺时针读数。

[动态天气](src/simulation/environment/WeatherSystem.ts)按模拟时间每秒更新 20 次。阵风改变风速和方向，降雨强度随时间波动，路面水膜变化稍有滞后。暂停时天气冻结，重置赛车后回到本次初始风场。

<details>
<summary>六种预设的初始气温、路温、风速、水膜与自动配胎</summary>

| 工况 | 气温 / 路温 | 风速（m/s） | 等效水膜 | 自动配胎 |
| --- | --- | --- | --- | --- |
| 晴天 | 15 / 32°C | 0.5–2.4 | 无 | 保留干胎，从雨胎切回时选软胎 |
| 高温干地 | 34 / 52°C | 1.1–3.5 | 无 | 同干地 |
| 有风 | 15 / 32°C | 5.5–9.0 | 无 | 同干地 |
| 小雨 | 18 / 21°C | 1.7–4.5 | 0.28 mm | 绿 · 半雨胎 |
| 大雨 | 14 / 16°C | 2.4–5.6 | 1.15 mm | 蓝 · 全雨胎 |
| 大雨有风 | 14 / 16°C | 6.2–9.2 | 1.15 mm | 蓝 · 全雨胎 |

可以手动改配方对比。水膜越厚，车速越高，轮胎排水越困难。沟槽磨损和胎压也会影响可用抓地力。关闭磨损仍保留水膜影响。湿滑时路肩附着力进一步下降，车手提早减速，车轮带起水雾，警示灯闪烁。车辆、轮胎、试跑、下一圈规划和雨景共用本次天气输入。逐弯排水、局部积水深度差和车轮压出的干线尚未纳入抓地力计算。

</details>

<details>
<summary>雨滴、镜片、车身挂水、水雾和尾灯</summary>

- **头盔和车载镜头**使用[独立水珠与水膜](src/scene/camera/LensRain.ts)。雨滴在镜片各处独立撞击，先铺开、回缩并短暂附着。头盔水珠和折射共用倾斜的双曲率面罩。每个落点把[相对来流](src/scene/effects/RainFrame.ts)、重力和惯性力投影到当地切面，考虑车速、侧滑、横摆、制动、侧风和转头。较小的水珠容易滞留，达到附着阈值后才滑动。车载镜头使用平面保护玻璃。残留水膜会引起局部折射、散射和失焦，雨天镜头叠加轻微颗粒。经过已标注的隧道时停止新增雨滴，残留水膜继续消退。
- **[车身水珠和污迹](src/scene/vehicle/BodyWeather.ts)**分为附着的小水珠和流动的水迹。根据相对风速、侧滑、横摆、制动和重力，沿局部车身曲面累计水滴位移。三组水滴以不同速度滑动，起滑时刻和消散时间错开。过弯时旧水迹与新落点会有方向差，暂停时冻结。迎风面和背风面湿润程度不同。轮载、轮速和各轮接触的松散地面分别决定带起多少污物。湿柏油只积累少量路污。雨水冲刷会逐渐淡化泥点，转晴后车身水膜逐步消退，重置赛车或换站会清除积累。
- **胎面挂水和车后水雾**随水膜、轮速、车速及接地载荷变化。[胎面](src/scene/vehicle/TyreView.ts)上的水滴跟随车轮转动。[轮胎甩水](src/scene/effects/TyreSmoke.ts)还受沟槽与磨损影响，较大的液滴较快回落，前轮细雾沿侧箱外缘向后消散。后轮和扩散器卷起的雾带随车速抬升，并随侧风偏移。
- **尾灯与散射**　晴雨共用赛车模型自带的中央和尾翼灯具，点亮时发光强度相同，雨天保留警示闪烁。雾滴中的[红光散射](src/scene/vehicle/RainLight.ts)随光源距离、雾量和观察方向变化。可在[斯帕实机视频](outputs/2026-12-31_06_首载转向与雨战水雾/spa-rain.mp4)中查看侧面甩水、车身近景与车尾灯光。视频由模拟器逐帧采集，以 30 fps 播放。
- **雨线与湿地**根据相机和风的相对运动计算[雨线](src/scene/effects/Rain.ts)。风按时间累积位移。镜头附近每帧最多采样 16 个路面或路肩落点，雨滴触地后向下风侧溅起并受重力回落。空中雨线和近处溅水复用一次实例化绘制。[湿柏油](src/scene/environment/WetRoad.ts)按坡度、等效水膜和骨料起伏估算局部积水，露出的骨料保持粗糙，洼地可见雨滴涟漪和破碎的[倒影](src/scene/camera/WetOptics.ts)。积水图案固定在赛道坐标上，只影响画面。湿地关闭直道模式。

目前模拟单车行驶，缺少前车水雾造成的瞬时遮挡。水膜和光学参数采用实时渲染近似，详见[雨景参考](docs/sources.md#雨景与镜片)。

</details>

<details>
<summary>赛道近景、光影、转播与材质来源</summary>

看台、维修楼和隧道沿相邻模块的[共同截面](src/scene/environment/BuildingStrip.ts)拼接，座席和门窗直接构成建筑表面。龙门架文字印在横梁正面，制动牌的印刷面随牌体一起倒伏和复位。外部镜头根据距离和高度调整近裁剪面，贴近车身时保留检视细节。[查看斯帕两个距离的修复前后对比](outputs/2026-12-30_06_赛道建筑抗闪烁/斯帕建筑对比.html)。

24 站共享[近景材质](src/scene/environment/TrackMaterials.ts)，保留各站原有的路肩配色、标牌内容和赛道边界。柏油、混凝土、护栏、路肩、标线、草地、砂石、维修区和标牌按材质分别处理受光、磨损与湿润。纹理按米铺设，沿用原有几何碰撞和轮胎接地数据。详见[材质来源和适用范围](docs/sources.md#赛道近景材质)。

**全赛历环境**　24 站共用斯帕的云影、曝光、天空反射、设施与树冠投影、看台及维修楼细节。各站按地形、场地类型和设施位置布置[近景植被](src/scene/environment/SpaWoodland.ts)。树冠图集只生成一次，天空反射按天气缓存，切站时释放旧站的遮蔽贴图。

[路面磨耗](src/scene/environment/SpaSurface.ts)沿柏油、标线与路肩连续分布。斯帕采用参考速度和走线，另外 23 站按弯道曲率估算制动与出弯加速区，并投影到模拟车手的走线上。关闭行车线仍能看到积胶。磨耗仅影响材质，车辆抓地、走线和碰撞边界保持原有逻辑。

**镜片与转播**　头盔镜片保留弧面边缘反光、擦痕和附着物。雨天头盔和车载镜头从当前画面提取局部亮源，按水珠厚度、表面斜率和撞击强度产生彩色散射。亮源图最大为 640 × 280，其他镜头和晴天跳过此步骤。[转播机位](src/scene/camera/Broadcast.ts)沿护栏与隧道布置，在长距离、坡顶与弯道间补充固定机位。转播时仅淡出视线附近的树片，保留原有树影。

[历史版本的全赛道环境实测](outputs/2026-12-30_09_全赛道环境与雨天光学/全赛道环境实测.html)提供镜片同帧对照和 24 站转播截图。按约 20 米间隔检查了 6,258 处车身中心视线，未检测到树片遮挡。该抽样不覆盖每帧和其他设施。斯帕大雨头盔视角在 Apple M4 上以 1280 × 640 预热后短测 75 帧，平均动画回调间隔 16.66 毫秒，不含加载、切站与界面开销。

</details>

### 轮胎与圈速

默认关闭「轮胎磨损」和「ERS 消耗」，轮胎保持最佳工作温度和零磨损，电池保持满电。打开两项开关后，可观察暖胎、过热、磨损和能量回收对圈速的影响。湿地水膜在两种设置下都会影响抓地力。

每个轮位靠近车图的大号百分比是磨损，外侧显示胎压和摄氏胎温。蓝色表示偏冷，绿色表示处于工作温区，橙红色表示偏热。点「换新胎」可清除磨损和平斑，保留圈次和里程。

<details>
<summary>五种配方的温度窗口、抓地力与磨损倍率</summary>

开启「轮胎磨损」后，四个车轮按轮载、纵横向滑移和胎体变形独立升温与散热。未被电机回收的摩擦制动功有一小部分通过轮辋延迟传给轮胎。胎面直接响应滑移，胎体升温较慢并影响胎压。偏离工作压力会减少可用抓地力。悬停在对应轮胎读数上可查看胎体温度。过热会加快磨损，累积磨损会削弱制动、转向和牵引能力。切换配方相当于换上新胎，干胎及半雨胎初温为 70°C，全雨胎为 40°C。行驶中开启磨损会沿用当前胎温。关闭磨损会立即清除磨损和平斑，保持最佳胎温，仍可发生瞬时抱死和冒烟。

| 配方 | 最佳胎温 | 工作区间 | 相对峰值抓地力 | 基础磨损倍率 |
| --- | ---: | ---: | ---: | ---: |
| 红 · 软胎 | 96°C | 88–104°C | 100% | 1.00 |
| 黄 · 中性胎 | 100°C | 91–109°C | 98% | 0.73 |
| 白 · 硬胎 | 104°C | 94–114°C | 96% | 0.52 |
| 绿 · 半雨胎 | 76°C | 65–87°C | 91% | 1.14 |
| 蓝 · 全雨胎 | 57°C | 45–69°C | 80% | 1.36 |

以上为[模拟器调校参数](src/simulation/vehicle/TyreCompound.ts)。表中的抓地力以无水膜、工作温度下的软胎为基准。雨胎在湿地的排水优势由[水膜模型](src/simulation/vehicle/Conditions.ts)另行计算。

</details>

### 空气动力学

在「空力与行车线」开启空气流场。待发车时可观察 **70 m/s** 的静态风洞预览，受力读数仍按实际车速计算。起步后烟流随速度、车身姿态和相对风变化。打开「压力系数」可查看车身 Cp 分布，关闭后恢复原涂装。

<details>
<summary>主动翼、贴体绕流、底板与实时空力读数</summary>

前翼左右双襟翼组件同步降低迎角。尾翼两片活动翼绕后部共同横轴整体收平，打开主翼上方通道。翼间连接件保持刚性随动，鼻锥与尾翼壳体作动杆沿安装点伸缩，开闭过渡为 300 ms。路面沿用默认沥青材质，观察车底时自动淡出。

根据各站高程和气温估计空气密度。车手规划、悬挂和空力显示使用相对来流。横风通过车身侧向力产生横摆力矩，侧倾会改变底板左右间隙和吸力。迎风面积、侧投影中心与底板宽度分布由 [RB22 模型投影](vehicles/rb22/rig/aero-projections.json)提取。烟流采用近似速度场及部件边界约束，翼面 Cp 以公开 NACA 0012 压力测点为参考。

- **流场计算**　车身与活动翼使用实模预烘焙的 25 mm 距离场，轮胎边界随轮轴更新。Web Worker 以最高 8 Hz 推演完整路径，避免实时遍历整车三角面。
- **连续显示**　沿来流方向逐截面构造烟带，两侧边缘随中心线连续推进。宽度在狭窄处提前收束，绕过障碍后逐渐展开。烟流按平滑后的弧长与局部流速计算通过时间，GPU 同步插值路径、截面和浓度。加载时记录车身和轮胎轮廓，首次打开后加载边界数据并启动求解。再次打开复用缓冲区，关闭后停止持续求解。高斯羽化与连续噪声浓度扩散形成柔和烟束。
- **贴体绕流**　根据侧滑与横摆反推上游采样位置，由轮前压力梯度、转向和各轮转速驱动绕流及尾迹。侧箱附近按车壳截面斜率引导烟流，允许分离，外围保留自由来流。烟束按行程和局部混合强度扩散、衰减，扩散器出口按各自位置上洗和扩散。
- **车底约束**　从模型生成下表面高度场，将车底纵向烟流限制在底板宽度及离地间隙内，沿中央木板两侧进入扩散器。底板采样补齐仅命中木板的断行，使用连续宽度边界，避免烟带逐顶点吸附栅格产生折痕。烟带采用错位入口、渐变宽度与连续浓度扩散，并随侧滑和车身横摆调整通道内的流向与流速。
- **空力读数**　前后轴分力及占比、阻力、L/D、主动翼模式和底板中段相对来流速度探针。

</details>

## 技术架构

[项目结构](#项目结构) · [回归测试](#本次验证记录) · [数据与署名](#模型开放数据与第三方署名)

[模拟核心](src/simulation/runtime/SimulationKernel.ts)以 **1/240 秒** 的固定步长推进[车辆与赛事状态](src/simulation/runtime/SimulationState.ts)。模拟车手、键盘驾驶和候选路线试跑使用相同的物理计算。候选车独立计时，试跑不会改写当前比赛的车况和圈速。

```mermaid
flowchart TD
    UI["操作界面 · 键盘输入"] --> Core["模拟状态与时钟 · 240 Hz"]
    Core --> Driver["驾驶控制"]
    Core --> Road["赛道环境"]
    Plan["路线规划 Worker"] --> Driver
    Driver -->|转向和踏板| Car["车辆动力学"]
    Road -->|风场、接地与碰撞| Car
    Car --> Race["赛事规则与计时"]
    Race -->|有效圈与失误反馈| Plan
    Race --> Replay["整圈与弯段回放"]
    Race --> Frame["车辆状态快照"]
    Car --> Frame
    Frame --> Scene["Three.js 渲染与 React 遥测"]
    Frame --> Flow["流场 Worker"]
    Flow --> Scene
```

| 模块 | 从哪里读起 |
| --- | --- |
| 驾驶控制 | [模拟车手](src/simulation/driving/AutomaticDriver.ts)和[玩家输入](src/simulation/driving/DriveControl.ts)生成驾驶指令，[驾驶辅助](src/simulation/driving/DrivingAssists.ts)处理转向和动力分配 |
| 路线学习 | [候选试跑](src/simulation/driving/PlanSearch.ts)比较连续弯，[逐弯学习](src/simulation/driving/DriverLearning.ts)记录表现，[规划队列](src/simulation/driving/PlanQueue.ts)负责过线交接 |
| 车辆动力学 | [整车](src/simulation/vehicle/Vehicle.ts)串联动力、四轮接地、悬架与空力。[手动车辆运动](src/simulation/vehicle/WorldMotion.ts)以世界坐标推进，[碰撞响应](src/simulation/vehicle/CollisionResponse.ts)处理减速和横摆 |
| 赛道环境 | [路面采样](src/simulation/environment/TrackEnvironment.ts)读取四轮和底板接触，按车身朝向计算相对风。[空间索引](src/tracks/SpatialIndex.ts)用于路面和护墙的邻域查询 |
| 赛事系统 | [赛事会话](src/simulation/race/RaceSession.ts)管理有效圈、进出站、[分段计时](src/simulation/race/Timing.ts)、[事故恢复](src/simulation/race/IncidentHandler.ts)和[回放记录](src/simulation/race/ReplayRecorder.ts) |
| 快照与渲染 | [物理线程](src/simulation/runtime/physics.worker.ts)分开发送[高频姿态帧](src/simulation/runtime/Frame.ts)与[仪表快照](src/simulation/runtime/Snapshot.ts)。主线程负责插值和画面更新 |

<details>
<summary>线程、碰撞检测与性能排查</summary>

- [Cruise](src/simulation/driving/Cruise.ts)保留会话入口与界面兼容接口。[物理时钟](src/simulation/runtime/SimulationClock.ts)独立于浏览器绘制帧率。过线时按跨线比例分配时间与距离，避免下一计时圈少走一截。
- [物理线程客户端](src/simulation/runtime/PhysicsClient.ts)循环复用三个可转移缓冲区，行车线控制点以双精度数组传输。计时表在分段、过线和场次切换时更新，重置时丢弃旧消息。物理线程不可用时退回主线程固定步长计算。
- [碰撞检测](src/tracks/VehicleSweep.ts)对车身、车翼和车轮做扫掠检测。Rapier WASM 可用时细化接触点和穿入深度。加载失败时保留分离轴检测与碰撞响应。
- [赛道分块](src/scene/environment/SurfaceTiles.ts)保留三角形和碰撞索引。主视角、回放和近远阴影分别检查可见范围，再合并相邻绘制区间。暂停后画面稳定且流场关闭时停止重复绘制，操作镜头和切换设置会唤醒渲染。
- 在浏览器开发者工具查看三维画布的 `data-physics` 与 `data-contacts`，确认当前执行路径。`data-physics-ms`、`data-main-ms`、`data-frame-ms` 和 `data-gpu-ms` 用于区分物理计算、主线程、帧间隔及 GPU 开销。GPU 计时不可用时，场景分辨率仍会根据帧间隔调整。

</details>

### 模拟范围

当前支持单车驾驶与赛道设施碰撞。接触响应采用平面冲量近似，暂未模拟多车碰撞、部件断裂、翻滚或前车水雾。各站按公布圈长校准，部分高程、缓冲区与护墙位置由公开资料估算。车辆参数和气流可视化适合比较不同设置的趋势，精度受公开数据与实时计算预算限制。

[逐站数据及精度](docs/sources.md#全赛道环境与精度) · [动力学参数依据](docs/vehicle-dynamics.md) · [翼面压力参考](docs/sources.md#翼面压力与烟流速度参考) · [素材与许可](#模型开放数据与第三方署名)

## 项目结构

| 目录 | 用途 |
| --- | --- |
| [src/app](src/app/) · [src/ui](src/ui/) | 应用入口、驾驶按键、控制栏、遥测和回放面板 |
| [src/simulation](src/simulation/) | 模拟运行时、驾驶、车辆动力学、环境和赛事系统 |
| [src/scene](src/scene/) | Three.js 场景、赛车装配、相机、材质、雨景和空力展示 |
| [src/tracks](src/tracks/) · [circuits](circuits/) | 赛道加载、路面几何、空间索引、碰撞边界与各站原始资料 |
| [vehicles](vehicles/) · [public](public/) | 车辆模型源文件、装配参数、浏览器使用的模型和贴图 |
| [references](references/) · [docs](docs/) | 数据来源、模型假设和第三方署名 |
| [scripts](scripts/) · [tests](tests/) | 赛道与模型构建脚本、自动测试和整圈验证 |
| [outputs](outputs/) | 实机图片、视频与历史验证报告 |

<details>
<summary>赛道文件、坐标、维修区路径和行车线</summary>

每站使用 `circuits/<目录名>/circuit.json` 作为正式运行入口，本站原始地图、高程和遥测位于同目录的 `sources/`。`circuits/catalog.json` 维护顺序、稳定 ID 与目录映射。选图摘要由构建脚本生成到 `src/tracks/generated/`。页面和规划 Worker 使用同一异步加载器，静态注册表供 Node 测试使用。开发版逐站导入 `circuits/*/circuit.json`。生产版由[构建插件](scripts/runtime-assets.mjs)为每站生成一个带内容哈希的 JSON 地址，页面和各 Worker 复用地址。Vite 同时检查页面与 Worker 的模块边界。构建资产索引写入 `dist/.vite/manifest.json`。

车型原始资料和绑定位于 `vehicles/`，浏览器发布模型位于 `public/vehicles/`。`references/` 保存各站共同引用的完整上游数据及车辆动力学参考。

中心线使用米制 Y 向上坐标，`s` 是闭合主赛道里程。每站文件包含高程、左右路宽、路肩断面、维修区路径与车位、弯号及连续弯组、分段计时点和主动翼区间。维修区 `surfacePoints` 给出快车道中心线，`points` 给出车辆驶入、驶离工作区车位的路线。维修道采样编号与主赛道里程分开，限速区长度按快车道三维弧长计算。小地图跟随车辆在维修道上的实际位置。装配时，两条路径按主赛道曲线对齐并线端点，随后根据路面三角形校正高度。亚斯码头的 `pitRamp` 覆盖下穿隧道两端的坡道，保留独立高程。

[行车线](src/simulation/driving/RacingLine.ts)按当前圈已行驶距离绘制，出站圈从维修区起步，回场圈在车位结束。更新方案时复用网格和颜色缓冲区。隐藏走线后，再次开启时才绘制最新方案。

</details>

## 开发与验证

日常开发使用 `npm run dev`，生产构建使用 `npm run build`，输出在 `dist/`。单元与集成测试通过 `npm test` 运行，整圈测试单独执行。

### 本次验证记录

2026-12-31 使用 Node.js 24.14.0 和 Apple M4 上的 Chrome 测试。浏览器和无界面模拟各自使用固定配置对比，实机的随机风场与历史学习记录会影响成绩。

| 验证 | 结果 |
| --- | --- |
| 类型检查、生产构建 | 通过。首屏选站 JS 约 383 kB，生产 JS 单文件均小于 500 kB。碰撞 WASM 和模型单独加载 |
| [基础测试](tests/) · [模拟核心测试](tests/driving/simulation.ts) | 184 项通过，涵盖驾驶、碰撞、计时、天气同步、车身挂水、水雾、学习隔离与回放 |
| 本地选择斯帕 | 禁用浏览器缓存，选站页就绪 360 ms 后点击。生产构建各测 3 次，点击到赛道按钮可用的中位数由 2.12 秒降至 1.81 秒。开发版清空 Vite 依赖缓存后首次点击直接进入赛道 |
| [斯帕风雨追车测试](tests/manual/performance.ts) | 固定 720p、45 秒。超过 200 km/h 的 1,196 帧中，前后均未观察到超过 25 ms 的动画回调间隔。主线程渲染均值由 2.29 增至 2.60 ms，GPU 采样均值由 13.45 降至 10.73 ms，P99 由 18.39 增至 37.31 ms，仍有尖峰 |
| [24 站整圈回归](tests/runners/circuits.ts) | 此前 24 站动态风雨均完成出站、有效计时圈与回站，启用赛道接触、真实胎耗和 ERS |
| [此前的斯帕雨天高速与多圈实测](outputs/2026-12-31_04_资源与运行性能优化/性能对比.md) | 720p 头盔高速 GPU 均值下降 8.1%，主线程渲染均值增加 0.375 ms。三次过线窗口均无超过 25 ms 的回调间隔，计时与基线一致 |

此前版本另完成了干地、大雨、动态风雨各 24 站共 72 次回归，并保留以下记录供复测。

| 历史验证 | 结果 |
| --- | --- |
| [斯帕连续 5 圈](tests/runners/reference-lap.ts) | 最快 **1:46.574**，平均 **1:46.746** |
| 摩纳哥候选路线搜索 | 开启赛道接触与路线试跑，计时圈 **1:23.509** |

全赛道回归默认跳过候选路线搜索。斯帕连续圈和摩纳哥带 `--plan` 的测试另行验证走线规划。

<details>
<summary>复现测试与检查赛道数据</summary>

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动本地开发服务 |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm run build` | 类型检查与生产构建 |
| `npm test` | [24 站维修区接地、隔墙净空与三种圈次的走线检查](tests/architecture/architecture.ts)，以及[轮胎力、悬架载荷、空力与能量收支](tests/vehicle/physics.ts)、驾驶、模型和流场回归 |
| `npm run tracks:check` | 校验 24 站 Schema 与生成索引的一致性 |
| `npm run tracks:build` | 校验独立赛道文件，生成目录与加载索引 |
| `npm run test:performance` | [固定输入性能测试](tests/runners/performance.ts)，统计斯帕动态风雨下的物理耗时、过线和候选路线规划 |
| [浏览器实测页](tests/manual/performance.html) | 启动开发服务后访问 `/tests/manual/performance.html`。生产版同场景复测方法见[性能报告](outputs/2026-12-31_04_资源与运行性能优化/性能对比.md) |
| `npm run test:reference` | 从斯帕维修区出发，检查出站、计时圈、回站、过线姿态连续性及每圈方向盘反向调整次数 |
| `REFERENCE_LAPS=5 npm run test:reference` | 检查斯帕五个连续计时圈的合法性和圈速稳定性 |
| `npm run test:reference -- --bus-stop` | 比较斯帕最后两个弯的走线、用时和轮胎越线幅度 |
| `npm run test:circuits -- --contacts` | 24 站加载实际护墙和缓冲区，验证出站、计时和进站。追加 `--weather=rain` 验证大雨、轮胎磨损和 ERS 消耗 |
| `npm run test:circuits -- --contacts --weather=windRain --dynamic` | 以固定初始风场复现 24 站的动态阵风、雨量和水膜变化，同时开启轮胎磨损与 ERS 消耗 |
| `npm run test:circuits -- --contacts --track=mc-1929 --plan` | 摩纳哥完整候选路线试跑。默认全赛道回归跳过候选搜索 |
| `npm run test:circuits` | 检查全赛道进出站与跑圈流程 |
| `npm run test:circuits -- --conditions` | 24 站 × 6 种固定基准工况，自动配胎，开启轮胎磨损和 ERS 消耗，检查固定走线下的出站、计时和回站 |
| `node scripts/vehicles/calibrate-gearing.mjs` | 使用项目内公开遥测复算各挡总传动比及样本数 |
| `node scripts/vehicles/measure-aero.mjs --check` | 核对车身投影面积、侧投影中心和底板宽度分布 |

</details>

<details>
<summary><strong>数据与模型构建管线</strong></summary>

`npm run dev` 和 `npm run build` 使用仓库内的生成数据。重建赛道数据需要额外安装 Python 依赖。

```sh
python3 -m pip install -r scripts/requirements.txt
```

赛道修改直接写入 `circuits/<目录名>/circuit.json`，再运行 `npm run tracks:build`。外部标准数据可按以下命令导入。

```sh
npm run tracks:build -- --import path/to/circuit.json
npm run tracks:check
```

修改中心线或路肩时，先更新对应赛道的 `sources/layout/road-control.json`。其中 `straights` 用本地米数记录平面直线的起止里程，负起点表示跨越计时线。`pitXZ` 保留维修道在原始平面坐标系中的位置，重建时随新发车线方向重新配准。主赛道在已标定的直道之间平顺连接，保留弯心和进出站口。除 Spa 的独立双维修区外，其他 23 站按实际里程平滑维修道采样，并约束接入主赛道的两端。运行 `python3 scripts/circuits/build-road.py` 后再重建周边场景。使用 `python3 scripts/circuits/build-road.py --check` 可只读校验 24 站路面。

维修区资料位于每站的 `sources/pit-lane/pit-profile.json`。门号按行驶顺序排列，换赛季时需与 FIA 维修区图一同复核车库朝向、车队分配及限速线位置。各站的资料年份、长度来源和估算范围见[维修区说明](docs/sources.md#全赛道维修区与路牌)和[逐站对照表](docs/sources.md#逐站地图匹配情况)。

更新周边场景时先运行 `python3 scripts/circuits/build-trackside.py`，再运行 `npm run tracks:build`。脚本依赖 NumPy 和 SciPy，使用本地归档重建 24 站，保留 Spa 双维修区、彩色铺装及局部墙线。草地、砂石及护墙位置由 [断面脚本](scripts/circuits/runoff.py) 离线计算，比赛说明和估算范围见[逐站来源](docs/sources.md#全赛道环境与精度)。只读复核用 `python3 scripts/circuits/build-trackside.py --check`。补齐缺失地表资料时运行 `python3 scripts/circuits/fetch-trackside.py --surfaces`，只有追加 `--refresh` 才会覆盖已有的地图快照。重新下载地形还需 Pillow。

导入文件必须符合 `CircuitData`，并匹配 `circuits/catalog.json` 中注册的 ID 与目录名。构建会检查闭合里程采样、维修区路径、弯组覆盖、分段与直道区。原始下载资料存入对应赛道的 `sources/`，地形、地图注记和维修区道路抓取脚本继续用于更新来源。

```text
scripts/circuits/fetch-trackside.py       → circuits/<赛道>/sources/layout/trackside-osm.json
scripts/circuits/fetch-trackside.py --surfaces → circuits/<赛道>/sources/layout/runoff-osm.json
scripts/circuits/fetch-landscape.py       → circuits/<赛道>/sources/elevation/landscape.json
scripts/circuits/build-road.py            → circuits/<赛道>/circuit.json
scripts/circuits/build-trackside.py       → circuits/<赛道>/circuit.json
scripts/circuits/build-circuits.mjs       → circuit-summaries.json、CircuitLoader.ts、CircuitRegistry.ts
scripts/circuits/fetch-elevation.py  → circuits/<赛道>/sources/elevation/eudem25m.json
scripts/circuits/fetch-circuit-terrain.py → circuits/<赛道>/sources/elevation/terrain.json
scripts/circuits/fetch-markings.py       → circuits/<赛道>/sources/annotations/map.json
scripts/circuits/fetch-pit-lanes.py      → circuits/<赛道>/sources/pit-lane/map.json
scripts/circuits/build-pace-benchmark.py → <指定场次目录>/benchmark.json
scripts/vehicles/prepare-model.mjs       → public/vehicles/rb22/model.glb、manifest.json
scripts/vehicles/build-plan-view.mjs     → vehicles/rb22/instruments/plan-view.json
scripts/vehicles/build-wheel-rig.mjs     → vehicles/rb22/rig/wheels.json
scripts/vehicles/build-suspension-rig.mjs → vehicles/rb22/rig/suspension.json
scripts/vehicles/build-wing-rig.py       → vehicles/rb22/rig/active-wings.json、wing-actuators.json、wing-hinges.json
scripts/vehicles/build-airflow-boundary.py → public/vehicles/rb22/airflow-boundary.bin、vehicles/rb22/rig/airflow-boundary.json
```

资料归档使用 `python3 scripts/circuits/archive-sources.py`，可加 `--circuit bahrain` 只更新一站。归档优先 2026，再按 2025、2024、2023 回退。巴林固定优先采用 2025 萨基尔。每站的五类资料由 `source.json` 记录年份、出处和 SHA-256。原始地形测量年份未知时保留空值。

`python3 scripts/circuits/index-source-documents.py` 提取 FIA 图中可读取的分段与维修区标记（需单独安装 `PyMuPDF`）。扫描版图纸保留原件，未提取字段不填猜测值。这两个脚本只更新 `sources/`，不会写入 `circuit.json` 或自动改变赛道模型。

高程采样按目录名调用，可运行 `python3 scripts/circuits/fetch-elevation.py shanghai`。比赛基准按场次目录调用，可运行 `python3 scripts/circuits/build-pace-benchmark.py circuits/spa/sources/sessions/race-pace`。

更新原始赛车模型时，将新 GLB 放到 `vehicles/rb22/sources/rb22-community.glb`，再依次执行 `npm run model:build`、`npm run rig:build`、`node scripts/vehicles/build-suspension-rig.mjs`（重建底板探针与悬架连杆）和 `python3 scripts/vehicles/build-wing-rig.py`（重建翼面分片）、`python3 scripts/vehicles/build-airflow-boundary.py`（重建烟流距离场），最后运行 `node scripts/vehicles/build-plan-view.mjs` 同步俯视状态图。

模型预处理同时输出 `artifacts/vehicles/rb22/rb22-inspection-v01.glb` 与 `inspection-manifest.json`，用于本地核验。

模型处理使用 glTF Transform、meshoptimizer 和 glTF Validator。赛道处理使用 Node.js 与 Python。

</details>

## 功能与进度

| 任务标识 | 主题 | 状态 | 更新日期 | 当前实现 |
| --- | --- | --- | --- | --- |
| 2026-12-31_06_首载转向与雨战水雾 | 首次选站、键盘转向、车身水流与尾灯雾中散射 | 已完成 | 2026-12-31 | [斯帕实机视频](outputs/2026-12-31_06_首载转向与雨战水雾/spa-rain.mp4) · [雨天追车原图](outputs/2026-12-31_06_首载转向与雨战水雾/spa-rain.jpg) |
| 2026-12-31_05_README雨天头盔视角 | 更新实机画廊中的斯帕雨天维修区画面 | 已完成 | 2026-12-31 | [实机画廊](#实机画面) · [头盔视角原图](outputs/2026-12-31_05_README雨天头盔视角/spa-helmet-rain.png) |
| 2026-12-31_04_资源与运行性能优化 | 资源分块、雨天渲染和多圈调度 | 已完成 | 2026-12-31 | [实测报告与画面对照](outputs/2026-12-31_04_资源与运行性能优化/性能对比.md) |
| 2026-12-31_03_README与发布 | 重整驾驶指南、源码导航与可复现的验证记录 | 已完成 | 2026-12-31 | [快速开始](#快速开始) · [验证记录](#本次验证记录) |
| 2026-12-31_02_模拟核心解耦 | 统一模拟时钟与状态、驾驶与物理解耦、赛道环境、赛事规则与整圈回放 | 已完成 | 2026-12-31 | [架构](#技术架构) · [模拟核心](src/simulation/runtime/SimulationKernel.ts) · [回归测试](tests/driving/simulation.ts) |
| 2026-12-31_01_驾驶物理与线程重构 | 手动驾驶、逐圈学习、赛道碰撞与独立物理线程 | 已完成 | 2026-12-31 | [实机画面](outputs/2026-12-31_01_驾驶物理与线程重构/spa-manual.jpg) · [操作](#驾驶模式与动力回收) · [物理线程](src/simulation/runtime/) · [驾驶测试](tests/driving/player.ts) |

<details>
<summary>历史更新与实机对照</summary>

| 任务标识 | 主题 | 状态 | 更新日期 | 当前实现 |
| --- | --- | --- | --- | --- |
| 2026-12-30_13_盔顶涂装与车轮动感 | 非对称盔顶涂装、四轮独立旋转模糊与弯道回放 | 已完成 | 2026-12-30 | [座舱](outputs/2026-12-30_13_盔顶涂装与车轮动感/cockpit.jpg) · [俯视](outputs/2026-12-30_13_盔顶涂装与车轮动感/helmet-top.jpg) · [斯帕实机视频](outputs/2026-12-30_13_盔顶涂装与车轮动感/spa-wheel-motion.mp4) |
| 2026-12-30_12_悬挂雨战与光影 | 四轮悬挂、车身水迹、尾灯与水雾、头盔和赛道光影 | 已完成 | 2026-12-30 | [实机对照与帧时间（历史版本）](outputs/2026-12-30_12_悬挂雨战与光影/实机对照.html) · [雨天追车](outputs/2026-12-31_06_首载转向与雨战水雾/spa-rain.jpg) |
| 2026-12-30_11_README实机截图 | 座舱、雨天追车、隧道、坡顶与实时遥测 | 已完成 | 2026-12-30 | [实机画面](#实机画面) · [五张原图（历史版本）](outputs/2026-12-30_11_README实机截图/) |
| 2026-12-30_10_车手联动与平台优化 | 白衣车手、腕部动作、隧道朝向与渲染开销 | 已完成 | 2026-12-30 | [同帧对照与声音方案](outputs/2026-12-30_10_车手联动与平台优化/车手与隧道实测.html) · [头盔视角实机](outputs/2026-12-30_10_车手联动与平台优化/头盔视角实机.jpg) · [车手动作](src/scene/vehicle/Driver.ts) |
| 2026-12-30_09_全赛道环境与雨天光学 | 24 站环境、雨天水珠散射与转播避让 | 已完成 | 2026-12-30 | [全赛道环境实测](outputs/2026-12-30_09_全赛道环境与雨天光学/全赛道环境实测.html) · [镜片散射](src/scene/camera/WetOptics.ts) · [转播机位](src/scene/camera/Broadcast.ts) |
| 2026-12-30_08_斯帕光照与环境 | 斯帕光照、柏油和路肩磨耗、林带、维修楼与头盔镜片 | 已完成 | 2026-12-30 | [斯帕阶段对照与驾驶短测（历史版本）](outputs/2026-12-30_08_斯帕光照与环境/斯帕环境对比.html) · [场景光照](src/scene/environment/SpaLight.ts) · [镜片](src/scene/camera/CameraOptics.ts) |
| 2026-12-30_07_BlindCrest环境与光照 | Blind Crest 环境、光照与路面研究 | 已完成 | 2026-12-30 | [四段实机画面与斯帕改进建议](outputs/2026-12-30_07_BlindCrest环境与光照/Blind%20Crest%20环境与光照研究.html) |
| 2026-12-30_06_赛道建筑抗闪烁 | 24 站看台、维修楼、龙门架和标牌抗闪烁 | 已完成 | 2026-12-30 | [斯帕同机位对比](outputs/2026-12-30_06_赛道建筑抗闪烁/斯帕建筑对比.html) · [建筑](src/scene/environment/CircuitBuildings.ts) · [回归检查](tests/visualization/presentation.ts) |
| 2026-12-30_05_曲面镜片与车身挂水 | 曲面镜片、分天气风场、雨滴落地和车身挂水 | 已完成 | 2026-12-30 | [工况](#赛道工况) · [镜片](src/scene/camera/LensRain.ts) · [车身](src/scene/vehicle/BodyWeather.ts) |
| 2026-12-30_04_湿柏油与镜片撞雨 | 24 站近景材质、设施阴影、湿柏油与镜片撞雨 | 已完成 | 2026-12-30 | [近景材质](src/scene/environment/TrackMaterials.ts) · [赛道工况](#赛道工况) · [镜片](src/scene/camera/LensRain.ts) |
| 2026-12-30_03_雨景与跟车镜头 | 雨景、镜片、轮胎与车尾机位 | 已完成 | 2026-12-30 | [雨天视野](#赛道工况) · [跟车镜头](src/scene/camera/ChaseMount.ts) · [轮胎管理](src/ui/controls/VehicleStatus.tsx) |
| 2026-12-30_02_天气与发车 | 降雨、湿地反射、控制台和离合起步 | 已完成 | 2026-12-30 | [天气](#赛道工况) · [控制台](src/app/App.tsx) · [发车](src/ui/controls/GridStart.tsx) |
| 2026-12-30_01_多工况物理 | 干湿路面、轮胎热传递、相对来流和动力响应 | 已完成 | 2026-12-30 | [使用说明](#赛道工况) · [标定依据](docs/sources.md) · [全赛道回归](tests/runners/circuits.ts) |
| 2026-12-29_08_整车物理校核 | 24 站空力、四轮受力与温度、动力回收及驾驶策略 | 已完成 | 2026-12-30 | [整车模型](src/simulation/vehicle/) · [模拟车手](src/simulation/driving/Cruise.ts) · [物理回归](tests/vehicle/physics.ts) |
| 2026-12-29_07_Spa转向与帧平顺性 | Spa 出入站走线、全车转向与出弯控制、画面平滑和渲染开销 | 已完成 | 2026-12-29 | [车手控制](src/simulation/driving/Cruise.ts) · [车身插值](src/scene/vehicle/CarMotion.ts) · [整圈回归](tests/runners/reference-lap.ts) · [画面回归](tests/visualization/presentation.ts) |
| 2026-12-29_06_全赛道边界修复与复检 | 24 站道路边界、隔墙、标牌、孤立路肩和碰撞同步，逐米相机复检 | 已完成 | 2026-12-29 | [当前报告与逐米回放](outputs/2026-12-29_06_全赛道边界修复与复检/边界复检.html) · [边界生成](src/scene/environment/landscape.worker.ts) · [回归检查](tests/visualization/presentation.ts) |
| 2026-12-29_05_全赛道相机巡检 | 24 站主路及维修道逐米相机检查，含护墙、路肩和标牌 | 已完成 | 2026-12-29 | 历史回放仅保留在本地，线上请查看[修复后复检报告](outputs/2026-12-29_06_全赛道边界修复与复检/边界复检.html) |
| 2026-12-29_04_赛道环境与直道模式 | 四轮胎温布局、Spa 直道模式与 24 站场景衔接 | 已完成 | 2026-12-29 | [控制台](src/ui/controls/VehicleStatus.tsx) · [直道模式](src/simulation/driving/Cruise.ts) · [赛道场景](src/scene/environment/) · [逐站检查](tests/visualization/presentation.ts) |
| 2026-12-29_03_轮胎温度与车手调校 | 四轮胎温、配方圈速差异与斯帕进攻策略 | 已完成 | 2026-12-29 | [轮胎模型](src/simulation/vehicle/Tyre.ts) · [控制台](src/ui/controls/VehicleStatus.tsx) · [车手策略](src/simulation/driving/Cruise.ts) · [联动测试](tests/vehicle/tyre-controls.ts) |
| 2026-12-29_02_斯帕走线与学习 | 斯帕车手走线寻优、赛道边界与跨圈学习 | 已完成 | 2026-12-29 | [路线策略](src/simulation/driving/KerbLine.ts) · [驾驶控制](src/simulation/driving/Cruise.ts) · [整圈验证](tests/runners/reference-lap.ts) |
| 2026-12-29_01_赛道路缘与碰撞 | 24 站道路平顺性、地表衔接与近场碰撞 | 已完成 | 2026-12-29 | [场景](src/scene/environment/) · [接地与碰撞](src/tracks/) · [逐站校验](tests/visualization/presentation.ts) |

</details>

## 模型、开放数据与第三方署名

| 资源 | 作者与来源 | 项目用途及许可 |
| --- | --- | --- |
| 车辆接触求解 | [Rapier 3D](https://github.com/dimforge/rapier.js) · @dimforge/rapier3d-compat 0.12.0 | [Apache-2.0](https://github.com/dimforge/rapier.js/blob/master/LICENSE)。在物理线程按需加载 WASM，细化撞墙接触点与穿入深度 |
| **2026 Redbull RB22** | Dave Love（Tyler_Dave），[Sketchfab 原作](https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383) · [AgentiLoop/F1 上游版本](https://github.com/AgentiLoop/F1) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。上游调整了金色紧固件贴图。Formula one 保留原涂装，烘焙模型变换，按 1.90 m 参考宽度缩放，并绑定车轮、主动翼与悬架。[修改与署名记录](vehicles/rb22/sources/UPSTREAM-CREDITS.md) · [模型清单](public/vehicles/rb22/manifest.json) |
| [白衣车手](public/drivers/white-suit.glb) | [Mint 赛车服](https://mint.gg/free-3d-models/race-car-driver-character) · [Miodrag Sejic 手部](https://github.com/GodotVR/godot-xr-tools/blob/6fc5361db295c12b5e51ee5b9fee09751a4458e7/addons/godot-xr-tools/hands/License.md) | CC0。改为坐姿、重绘服装、绑定手腕与双肘，预制握持及拨片姿态。头盔与护颈由项目构建 |
| 赛道近景材质 | [Poly Haven](https://polyhaven.com/textures) · [作者及各贴图来源](docs/sources.md#赛道近景材质) | [CC0](https://polyhaven.com/license)。[本地贴图](public/materials/)用于柏油、混凝土、金属与缓冲区地表 |
| 24 站平面布局 | Tomislav Bacinger，[f1-circuits](https://github.com/bacinger/f1-circuits) | 经纬度中心线用于生成缩略图、三维路带和发车格。[MIT](references/circuits/layouts/LICENSE-layout.md) |
| 24 站维修区道路 | © OpenStreetMap contributors · [Spa 原始道路](https://www.openstreetmap.org/way/323851541) · [各站道路数据](circuits/) | 按各赛道独立道路铺设入口、限速段、车位、出口与并线段。[ODbL 1.0](https://www.openstreetmap.org/copyright) |
| 弯号、计时线与直道区 | [F1 Sensor](https://github.com/Nicxe/f1_sensor) · [MultiViewer 地图](https://api.multiviewer.app/api/v1/circuits) · FIA 分站赛事图 | 配准起终点、弯道、分段与直道激活位置。[MIT 署名](references/circuits/annotations/LICENSE) · [地图来源及配准结果](circuits/) |
| 地形与高程 | [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) · [Open Topo Data / EU-DEM](https://www.opentopodata.org/datasets/eudem/) | Mapzen 瓦片生成其余 23 站的纵坡。Spa 另存有 EU-DEM 25 m 采样。地形数据按地区保留原提供方署名。[Mapzen 数据提供方与使用条件](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| 翼面风洞压力 | Ladson、Hill 与 Johnson，NASA TM 100526 | NACA 0012 双面压力测点用于翼面 Cp 配色与吸力面烟流速度参考。[实验数据与验证说明](https://tmbwg.github.io/turbmodels/naca0012_val.html) |
| 比赛遥测 | [OpenF1](https://openf1.org/)，逐站记录实际年份与场次 | 24 站归档参考圈、分段、车速与位置样本。保留 Spa 2024 年历史配准与节奏基准。[逐站资料](circuits/) · [年份与回退说明](docs/sources.md#全赛道资料归档) |
| 车辆动力学参考 | Juan Manzanero / Fastest-lap · TUM Institute of Automotive Technology | 历史 F1 拟合参数、通用赛车模型和轨迹优化配置。[Fastest-lap · MIT](references/vehicle-dynamics/fastest-lap_LICENSE) · [Open-Car-Dynamics · Apache-2.0](references/vehicle-dynamics/TUM_OCD_LICENSE) · [轨迹优化 · LGPL-3.0](references/vehicle-dynamics/TUM_trajectory_LICENSE) |

**赛事与技术文献**　FIA 赛道清单、分站赛事图、Spa 官方地图和赛事指南用于定位路宽、高程锚点、主动翼区间及刹车距离牌。Dallara F308 手册用于动力学查阅，开放再分发许可尚未核实。[逐项来源与赛道定位](docs/sources.md) · [动力学参考文献](docs/vehicle-dynamics.md)

**开源软件**

| 用途 | 项目与许可 |
| --- | --- |
| 页面与三维渲染 | React、React DOM、Three.js（MIT） |
| 开发与构建 | Vite、DefinitelyTyped 类型定义（MIT） · TypeScript（Apache-2.0） |
| 模型处理与校验 | glTF Transform、meshoptimizer（MIT） · Khronos glTF Validator（Apache-2.0） |
| 赛道与贴图处理 | NumPy、SciPy（BSD-3-Clause） · Pillow（HPND） |

前端依赖的锁定版本见 [package-lock.json](package-lock.json)，数据处理环境见 [Python 依赖清单](scripts/requirements.txt)。Formula one 用于个人学习与非商业演示，项目自身代码尚未指定开源许可证。

## 作者

**Michael** · 项目设计与驾驶体验<br>
**OpenAI Codex** · 开发协作
