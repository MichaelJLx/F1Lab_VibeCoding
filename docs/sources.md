# 素材与赛道数据

| 素材 | 在 Formula one 中的用途与修改 | 来源与许可说明 |
| --- | --- | --- |
| 2026 Redbull RB22 | Tyler_Dave 制作，经 AgentiLoop/F1 获取。上游修改了贴图中的金色紧固件；Formula one 烘焙模型变换、统一比例、拆分四轮与活动翼面，保留原车涂装。 | [Sketchfab 原作](https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [AgentiLoop/F1](https://github.com/AgentiLoop/F1) · [上游署名记录](../vehicles/rb22/sources/UPSTREAM-CREDITS.md) |
| [白衣车手](../public/drivers/white-suit.glb) | 取赛车服网格重排为斜躺坐姿，重做袖口与布料分区。使用手指骨骼权重烘焙握持、换挡和离合姿态。保留一侧网格，运行时镜像并分别控制双臂。 | [Mint Race Car Driver Character](https://mint.gg/free-3d-models/race-car-driver-character) 与 [Godot XR Tools 手部模型](https://github.com/GodotVR/godot-xr-tools/blob/6fc5361db295c12b5e51ee5b9fee09751a4458e7/addons/godot-xr-tools/hands/License.md) 均为 CC0，手部作者为 Miodrag Sejic |
| 车手姿势、头盔与 HANS | 参考弯道视线、固定握点和手指联动，为方程式座舱独立制作。尺寸由照片与当前车模估算。 | [Blind Crest 骑手](https://github.com/zavrenn/blind-crest/blob/4a563e7bb6666e07e83443a734ed31a89153e70e/src/rider.js#L506-L536) · [手指动作](https://github.com/zavrenn/blind-crest/blob/4a563e7bb6666e07e83443a734ed31a89153e70e/src/gloves.js#L311-L366) · [FIA 护颈示意](https://www.fia.com/sites/default/files/fia_standard_guidelines_-_frontal_head_restrain.pdf#page=8) |
| 摩纳哥主隧道 | 按比赛方向核对临港开口与陆侧实墙。 | [FIA 赛道图](https://www.fia.com/sites/default/files/media_kit_2026_gb_03.06_1.pdf#page=16) · [道路实拍](https://www.autoblog.nl/nieuws/we-reden-een-rondje-monaco-f1-circuit-video-3485456) |
| 24 站平面布局 | 将 Tomislav Bacinger 的经纬度中心线投影为米制坐标，用于赛道缩略图、路带和格线定位。 | [f1-circuits](https://github.com/bacinger/f1-circuits) · [MIT 许可全文](../references/circuits/layouts/LICENSE-layout.md) |
| 路宽、杆位与 Spa 高程 | FIA 清单提供参考宽度与杆位侧；Spa 官方地图提供离散高程点，赛事指南提供宽度范围。 | [FIA 2026 清单](https://www.fia.com/sites/default/files/circuits_fia20261104.pdf) · [2023 清单](https://www.fia.com/sites/default/files/circuits_fia20231022.pdf) · [2026 本地原件](../references/circuits/terrain/FIA-2026-circuits.pdf) · [2023 本地原件](../references/circuits/terrain/FIA-2023-circuits.pdf) · [Spa 官方地图](https://www.spa-francorchamps.be/assets/e70cff50-ae5d-4aaa-896b-54c8a953a357/all-plan-acces.pdf) · [赛事指南](https://press.fiawec.com/assets/fileuploads/66/12/66124edb6859e.pdf) |
| 其余 23 站高程 | 沿中心线采样 Mapzen 地形瓦片，5 站另用 OpenF1 参考圈修正相对高程。不同地区的原始数据提供方与使用条件见上游署名。 | [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) · [数据提供方与署名](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| 全赛道维修区 | 各站独立道路中心线，按共同地理原点转换为米制坐标，连接主赛道、车位及限速段。 | © OpenStreetMap contributors · [ODbL 1.0](https://www.openstreetmap.org/copyright) · [原始道路及 way 编号](../circuits/) · [运行坐标](../circuits/) |
| 弯号、计时线与直道区 | F1 Sensor 地图注记与 MultiViewer 坐标配准到赛道中心线，FIA 分站图补充直道激活点与分段位置。 | [F1 Sensor](https://github.com/Nicxe/f1_sensor) · [MIT 许可](../references/circuits/annotations/LICENSE) · [原始地图](../circuits/) · [FIA 位置补充与来源](../circuits/) |
| Spa 轨迹与计时 | OpenF1 比利时站历史正赛数据。2024 年佩雷兹第 44 圈用于路线参考，全场绿旗有效圈用于节奏对照。 | [OpenF1](https://openf1.org/) · [本地对照数据](../circuits/spa/sources/sessions/race-pace/benchmark.json) |
| 主动翼区间 | 根据 FIA 比利时站赛事图，将正常抓地条件下的启用区间近似映射到本地里程。 | [FIA Spa 分站图](https://www.fia.com/system/files/decision-document/2026_belgian_grand_prix_-_competition_notes_-_circuit_map_pit_lane_drawing_emergency_exits_map_and_red_zone.pdf) |


## 全赛道维修区与路牌

`fetch-pit-lanes.py` 按保存的 OSM way 编号获取道路，接续、方向与高程校正后的路径统一保存到各站 `CircuitData.pit`，由 `build-circuits.mjs` 校验。银石使用国际大奖赛维修区，铃鹿使用主维修区；亚斯码头出口保留下穿路径。所有赛道共用停车、出站、限速、并线和回站流程。

每站的 `sources/pit-lane/pit-profile.json` 记录 FIA 图页、沿行车方向的门号、车库侧别和红牛车位。门号表空项代表未编号区。车库正面范围、深度、门距与限速线锚点按道路和图示估计。构建脚本沿快车道三维弧长定位限速线，在车位两端各用 20 米平滑衔接工作区。车位中心与快车道横向相隔 3.45 米，这是模型参数。巴林、吉达和亚斯码头的扫描图索引未提取限速数值，暂用 80 km/h。

摩纳哥按 [FIA 2026 维修区图第 3 页](../circuits/monaco/sources/layout/fia-2026-circuit-map.pdf#page=3)布置。沿行车方向，车库在左，快车道在右，红牛使用 5 号门。按 [FIA 赛事说明](https://api.fia.com/system/files/decision-document/2026_monaco_grand_prix_-_race_directors_competition_notes.pdf#page=6)和[梅赛德斯赛前资料](https://media.mercedes-benz.com/en/article/43e3bdb1-6077-4b94-a35b-6c3dc5c165cb)采用 60 km/h 和 325 米。港区道路按入口和出口的高程衔接，避免把相邻上坡投影到车库地面。

19 站用公开资料中的维修道长度校准限速段，原始长度的起止定义可能与计时线不同。马德里借用[威廉姆斯披露的维修道全长](https://www.williamsf1.com/articles/ac591f6f-c39f-4302-b387-a139e1540a7a/the-spanish-gp-watchlist)，模型保留两栋维修楼的间隔。墨尔本、上海、赞德沃特及墨西哥城使用各站 `sources/sessions/2026/pit.json` 的 [OpenF1 进站记录](https://openf1.org/)。取通行不足 60 秒、停站 1.5 至 6 秒的记录，以通行时间减停站时间的中位数乘以 80/3.6，扣除另外 14 个有公开长度的同限速站点的中位差约 71.72 米，四舍五入到 5 米。该修正近似涵盖减速、起步和计时线位置差异。

赞德沃特的[赛前资料](https://lulop.com/it_IT/post/show/356617/2026-dutch-grand-prix-preview.html)列出 383 米，按 80 km/h 匀速需要 17.24 秒，超过[进站记录](../circuits/zandvoort/sources/sessions/2026/pit.json)扣除停站后的中位数 15.22 秒。两者可能指不同区间。模型暂用约 265 米，保留冲突记录供复核。

150／100／50 米牌按重刹区入口的路面里程布设。直道模式激活与关闭牌使用车辆同一份区域数据，维修区设置限速与解除牌。直道激活与计时位置的配准记录见 [赛道注记](../circuits/)。

## 全赛道环境与精度

在模型中，1 个长度单位对应 1 米。24 站采用各自的中心线、纵坡、维修区与弯道编号。三维闭环控制点折线长度按公布圈长校准，测试容差为 1 厘米。该容差只衡量总长，不表示任意位置的测量精度。

- [路面构建脚本](../scripts/circuits/build-road.py)使用各站归档的 `sources/layout/road-control.json` 原始平面控制点和路肩区间。保留原有里程采样，在近似等半径的弯段拟合圆弧，其他弯段平滑曲率。运行时用周期三次样条插值，曲线实际弧长与控制点折线长度略有差异。高度单独插值，纵坡随里程保留。
- 24 站共标定 112 段平面直线，总长 39,367 米。按归档中心线的方向投影直段节点，跨计时线的区间共用一条直线，在两端保留与弯道的连接。几何测试跳过每端 15 米，在内部每隔 2.5 米校验中心线与两侧路缘，横向容差 2 厘米。这项测试只检查模型内的直线度。部分加速区本身带有缓弯，例如奥斯汀 T11 至 T12。以上海为例，[F1 赛道介绍](https://www.formula1.com/en/information/china-shanghai-international-circuit-shanghai.7ESK3ZQ5DHqihx3DpPZKWL)给出约 1.2 公里的后直道，模型对其中本地里程 3650 至 4780 米施加直线约束，其余留给出入弯过渡。
- 22 站按已归档的维修道地图点拟合车库前直线。摩纳哥保留沿港区弯曲的快车道，Spa 保留独立测绘的双维修区。维修区隔墙按车库侧向与维修区所在侧确定，剔除与主护墙重合的面板和零碎短墙。赞德沃特出口局部向路肩外侧调整约 0.42 米，这是模型的净空修正。
- 24 站均用 OpenF1 参考圈检查平面走向。墨尔本、吉达、摩纳哥、新加坡和墨西哥城采用平滑后的相对高程，摩纳哥使用有位置记录的 2025 参考圈。赛车轨迹受走线及采样间隔影响，不能用于逐点确定路缘。另对 23 站的 MultiViewer 计时地图配准，马德里缺少该地图。修正摩纳哥 T19、迈阿密 T1、红牛环 T10、奥斯汀 T20、Spa T10/T11/T17、布达佩斯 T1/T12 的标记里程。布达佩斯 T1A 和 T12A 作为辅助点单独处理。
- 补入红牛环两个出口后，620 段路肩控制区间按同侧间距与转弯方向衔接为 348 段，宽度变化处渐变过渡。红牛环、摩纳哥、Spa、拉斯维加斯和墨西哥城的维修区开口单独保留。连接段根据现有数据推算。
- [赛道环境构建脚本](../scripts/circuits/build-trackside.py)将 [© OpenStreetMap contributors 的地图数据](https://www.openstreetmap.org/copyright)投影到本地赛道坐标，提取护栏、围墙、看台和建筑轮廓。地图快照及其衍生数据库遵循 ODbL 1.0。远景采用 [Mapzen Terrarium](https://registry.opendata.aws/terrain-tiles/) 地形，按 64 米网格插值。[原始提供方及许可](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
- 赛事图提供正常抓地条件下的直道模式激活点。模型采用弯号加偏移距离，部分出口和关闭位置为估值。巴林使用 2025 年萨基尔资料。缺少 2026 年激活点的赛道保留模拟区间。弯号牌、制动距离牌、直道模式牌和维修区牌按模型里程放置，遇到路肩、维修道和隔离网时调整侧别或宽度。实际比赛的临时标牌数量、外观及横向偏移尚未逐一核实。
- 归档的 [Spa 赛事图](../circuits/spa/sources/layout/fia-2026-circuit-map.pdf#page=2) 与 [新加坡赛事图](../circuits/singapore/sources/layout/fia-2026-circuit-map.pdf#page=2) 区分发车线与计时控制线。模型分别按 T5 前 150 米、T15 前 50 米和 T7 前 150 米、T14 前 140 米定位分段点。原始赛段长度保留在各站的 `fia-map-index.json`。圈计时仍使用模拟器原有起算点。
- 平面投影冲突处按道路宽度校正维修区净空，路肩避开汇入口。[亚斯码头出站隧道](https://www.formula1.com/en/latest/article/abu-dhabi-grand-prix-helpful-information-when-visiting-the-yas-marina-circuit.2U0AuXq2kXyz6OBxk4iJOc)使用独立下穿高程。隧道断面、坡长和车库门间距为模拟值，门号取自各站 FIA 图。
- 未取得同年测绘数据的区段采用路宽、弯道曲率与相邻路段间距估算护墙和缓冲区。路肩配色、宽高、砂石区、建筑体量、看台排数和部分位置有估算成分。奥斯汀维修区出口在本地里程 639 至 646 之间逐步收窄，避开主赛道左侧路肩。该区间来自模型净空检查。各站的临时设施仍需施工图、点云或带坐标的赛周影像逐项校准。

### 路肩外侧的地表与护墙

每站的 `sources/layout/runoff-osm.json` 保留地图要素编号、版本、编辑时间和经纬度。时间表示地图编辑日期，不能证明当年比赛使用了该布局。[断面计算](../scripts/circuits/runoff.py)先用邻近且方向相符的赛道线校正地图偏差，再按左右法线与封闭地表多边形、护墙线求交。断面计算使用修正后的中心线，保持原有路宽和计时坐标。赛道附近的普通围栏只在缺少主要防护线时作为辅助参考，街道赛不采用普通围栏。地图未标清的地表根据场地类型、路肩宽度和弯道位置补齐。部分永久赛道的沙地标签按砂石床解释，沿海及沙漠场地的自然沙地单独着色。

`trackside.left/right.sections` 每行按顺序记录里程、护墙、铺装、内草带、砂石床、外草带和沙地的外缘位置。除里程外均为相对中心线的横向距离，单位为米。相邻外缘重合表示这一带宽度为零，沙地至墙之间的余量为铺装。末尾可选的两个数表示铺装内窄砂石带的起点和终点。护墙距路肩的净距取护墙偏移减去该侧半路宽和渐变后的路肩宽度。双维修区局部墙线和汇入口在渲染时另外校正。

主赛道和维修道优先于地表铺设。近侧地表沿道路裁切，车轮与底板从同一批三角面读取接地高度。以干燥主路面为 1，模拟器给外侧铺装、草地、砂石、沙地分别取 0.94、0.61、0.53、0.49 的相对抓地系数。这些系数为模拟设定，未按赛道实测。四轮越界仍按赛道、路肩及维修道的范围判定。

近侧隔墙和固定设施采用分段碰撞盒，按车身朝向和道路高度检查 5.30 × 1.90 米的车体包络。碰到固定障碍会触发复位，不模拟车损。泡沫标牌受碰后倒伏。巴库两段紧邻的反向车道共用隔墙，墙位按两条路缘间的中线估算。远景建筑按地图位置使用固定朝向的立面贴图，楼层、窗户和颜色为程序生成，不参与碰撞。

林带使用固定在地形上的分层贴图，按场地类型和离道路的距离控制密度。林木位置、座席、车库门窗与沥青橡胶痕迹均由程序生成。铃鹿上下层道路分别保留净空，Spa 末段的维修区铺装从实际分岔段开始，外墙接到缓冲区末端。以上衔接按模型几何调整，未逐点实测。

赛事文件的局部说明优先于地图快照。没有公布纵向起止点的区域按本地弯心里程渐入渐出，未给出宽度的窄带按 3 米模拟。

- [红牛环 FIA 改造说明](https://api.fia.com/news/f1-ringing-changes-how-fia-finding-limit-red-bull-ring-thanks-key-circuit-updates)给出 T9、T10 出口左侧路肩外 2.5 米砂石带。保留其后铺装和远端砂石床。T1、T3、T4、T6 按白线附近布置砂石，模型统一取路边外约 1.8 米。新增出口路肩的具体宽度和长度为估算。
- [澳大利亚 2026](https://www.fia.com/system/files/decision-document/2026_australian_grand_prix_-_race_directors_competition_notes.pdf#page=7)用于修订 T6 和 T10 出口草带。[卡塔尔 2025](https://www.fia.com/system/files/decision-document/2025_qatar_grand_prix_-_race_directors_event_notes_v3.pdf#page=7)用于 T6、T10、T14、T16 的窄砂石带。[匈牙利 2025](https://www.fia.com/system/files/decision-document/2025_hungarian_grand_prix_-_race_directors_event_notes_v2.pdf#page=8)用于 T5 出口。
- [比利时 2022](https://www.fia.com/sites/default/files/decision-document/2022%20Spa%20Francorchamps%20Event%20-%20Event%20Notes.pdf#page=4)与赛道地图用于定位 T9 和 T17 外侧砂石。[英国 2025](https://www.fia.com/system/files/decision-document/2025_british_grand_prix_-_race_directors_event_notes_v2.pdf#page=7)确认 T18 出口有砂石床。[蒙扎 2026 同场地 F3 文件](https://www.fia.com/system/files/documents/doc_18_-_2026_monza_event_-_f3_monza_competition_notes_2026_v2.pdf#page=4)用于估算 T5 左侧沥青过渡。
- [加拿大 2025](https://www.fia.com/system/files/decision-document/2025_canadian_grand_prix_-_race_directors_event_notes_v2.pdf#page=9)给出 T4、T8、T14 白线至墙约 1.8 米，模型以路面边缘近似白线，侧别和沿程长度参考弯向估算。[吉达改造公告](https://www.formula1.com/en/latest/article/jeddah-corniche-circuit-announce-track-changes-ahead-of-2023-saudi-arabian.4iSwb5mSelxb07fA5W706f)给出 T14 右侧和 T20 左侧护墙分别后移 7.5 米和 5 米，模型将位移加在估算的原始墙线上。[中国 2026](https://www.fia.com/system/files/decision-document/2026_chinese_grand_prix_-_race_directors_competition_notes_.pdf#page=8)用于定位 T7 左侧轮胎墙。

### 逐站地图匹配情况

直道列给出受约束的段数与总长度，链接到本站控制点文件。下表统计各站左右两侧的断面数，每侧独立计数。护墙和地表两列分别表示通过筛选的地图匹配数，两列可以重叠。零表示该项没有可用地图断面，仍会采用赛事说明或模型估计。局部手工控制、出入口、相邻赛道净空和插值会影响最终网格，因此匹配数不能代表测量精度。各站名称链接运行数据，年份链接 FIA 赛事图。限速段长度链接逐站资料，含长度来源及年份。约数表示用全长或进站计时推估。车库左右按行车方向标注，门号按经过顺序排列。

| 赛道 | 赛事图 | 圈长（米） | 分段点（本地米） | 直道段数 / 米 | 路肩段数 | 护墙匹配 | 地表匹配 | 双侧总断面 | 限速段 m / km/h | 车库侧及红牛门号 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| [MELBOURNE](../circuits/melbourne/circuit.json) | [2026](../circuits/melbourne/sources/layout/fia-2026-circuit-map.pdf) | 5278 | 1753.0 / 3166.0 | [2 / 776](../circuits/melbourne/sources/layout/road-control.json) | 14 | 51 | 58 | 2112 | [约 280](../circuits/melbourne/sources/pit-lane/pit-profile.json) / 80 | 右 11、10、9、8 |
| [SHANGHAI](../circuits/shanghai/circuit.json) | [2026](../circuits/shanghai/sources/layout/fia-2026-circuit-map.pdf) | 5451 | 1430.0 / 2999.0 | [5 / 2615](../circuits/shanghai/sources/layout/road-control.json) | 10 | 192 | 73 | 2186 | [约 380](../circuits/shanghai/sources/pit-lane/pit-profile.json) / 80 | 右 8、9、10 |
| [SUZUKA](../circuits/suzuka/circuit.json) | [2026](../circuits/suzuka/sources/layout/fia-2026-circuit-map.pdf) | 5807 | 2184.0 / 4710.0 | [5 / 1391](../circuits/suzuka/sources/layout/road-control.json) | 14 | 1376 | 1256 | 2328 | [396](../circuits/suzuka/sources/pit-lane/pit-profile.json) / 80 | 右 16、15、14、13 |
| [BAHRAIN](../circuits/bahrain/circuit.json) | [2025](../circuits/bahrain/sources/layout/fia-2025-circuit-map.pdf) | 5412 | 1784.1 / 4058.3 | [5 / 2578](../circuits/bahrain/sources/layout/road-control.json) | 14 | 1539 | 53 | 2172 | [421](../circuits/bahrain/sources/pit-lane/pit-profile.json) / 80 | 右 7、8、9、10 |
| [JEDDAH](../circuits/jeddah/circuit.json) | [2025](../circuits/jeddah/sources/layout/fia-2025-circuit-map.pdf) | 6174 | 2180.7 / 4165.0 | [4 / 1070](../circuits/jeddah/sources/layout/road-control.json) | 16 | 0 | 0 | 2484 | [337](../circuits/jeddah/sources/pit-lane/pit-profile.json) / 80 | 左 14、15、16、17 |
| [MIAMI](../circuits/miami/circuit.json) | [2026](../circuits/miami/sources/layout/fia-2026-circuit-map.pdf) | 5412 | 1866.0 / 3596.0 | [5 / 1924](../circuits/miami/sources/layout/road-control.json) | 14 | 0 | 149 | 2172 | [378](../circuits/miami/sources/pit-lane/pit-profile.json) / 80 | 右 10、11、12 |
| [MONTREAL](../circuits/montreal/circuit.json) | [2026](../circuits/montreal/sources/layout/fia-2026-circuit-map-f540565b.pdf) | 4361 | 1092.0 / 2488.0 | [5 / 1195](../circuits/montreal/sources/layout/road-control.json) | 13 | 842 | 226 | 1750 | [405](../circuits/montreal/sources/pit-lane/pit-profile.json) / 80 | 左 33、34、35 |
| [MONACO](../circuits/monaco/circuit.json) | [2026](../circuits/monaco/sources/layout/fia-2026-circuit-map.pdf) | 3337 | 1051.0 / 2470.0 | [2 / 168](../circuits/monaco/sources/layout/road-control.json) | 21 | 18 | 5 | 1334 | [325](../circuits/monaco/sources/pit-lane/pit-profile.json) / 60 | 左 5 |
| [BARCELONA](../circuits/barcelona/circuit.json) | [2026](../circuits/barcelona/sources/layout/fia-2026-circuit-map.pdf) | 4657 | 1619.0 / 3384.0 | [3 / 1432](../circuits/barcelona/sources/layout/road-control.json) | 11 | 321 | 1541 | 1868 | [368](../circuits/barcelona/sources/pit-lane/pit-profile.json) / 80 | 右 13、14、15、16 |
| [SPIELBERG](../circuits/spielberg/circuit.json) | [2026](../circuits/spielberg/sources/layout/fia-2026-circuit-map.pdf) | 4326 | 1215.0 / 2912.0 | [4 / 1280](../circuits/spielberg/sources/layout/road-control.json) | 8 | 1524 | 1338 | 1724 | [360](../circuits/spielberg/sources/pit-lane/pit-profile.json) / 80 | 右 7、8、9 |
| [SILVERSTONE](../circuits/silverstone/circuit.json) | [2026](../circuits/silverstone/sources/layout/fia-2026-circuit-map.pdf) | 5891 | 1823.0 / 4287.0 | [5 / 1838](../circuits/silverstone/sources/layout/road-control.json) | 14 | 1577 | 1889 | 2356 | [509](../circuits/silverstone/sources/pit-lane/pit-profile.json) / 80 | 右 13、14、15 |
| [SPA](../circuits/spa/circuit.json) | [2026](../circuits/spa/sources/layout/fia-2026-circuit-map.pdf) | 7004 | 2130.7 / 5037.9 | [7 / 2192](../circuits/spa/sources/layout/road-control.json) | 27 | 2759 | 2649 | 3992 | [368](../circuits/spa/sources/pit-lane/pit-profile.json) / 80 | 右 13、14、15、16 |
| [BUDAPEST](../circuits/budapest/circuit.json) | [2026](../circuits/budapest/sources/layout/fia-2026-circuit-map.pdf) | 4381 | 1736.0 / 3278.0 | [4 / 1295](../circuits/budapest/sources/layout/road-control.json) | 14 | 235 | 442 | 1754 | [365](../circuits/budapest/sources/pit-lane/pit-profile.json) / 80 | 右 7、8、9 |
| [ZANDVOORT](../circuits/zandvoort/circuit.json) | [2026](../circuits/zandvoort/sources/layout/fia-2026-circuit-map.pdf) | 4259 | 1483.0 / 2935.0 | [2 / 747](../circuits/zandvoort/sources/layout/road-control.json) | 11 | 1585 | 1331 | 1706 | [约 265](../circuits/zandvoort/sources/pit-lane/pit-profile.json) / 80 | 右 8、9、10 |
| [MONZA](../circuits/monza/circuit.json) | [2026](../circuits/monza/sources/layout/fia-2026-circuit-map.pdf) | 5793 | 1909.0 / 3732.0 | [6 / 2853](../circuits/monza/sources/layout/road-control.json) | 10 | 477 | 618 | 2316 | [419](../circuits/monza/sources/pit-lane/pit-profile.json) / 80 | 右 18、19、20、21、22 |
| [MADRID](../circuits/madrid/circuit.json) | [2026](../circuits/madrid/sources/layout/fia-2026-circuit-map.pdf) | 5414 | 1839.0 / 3888.0 | [3 / 926](../circuits/madrid/sources/layout/road-control.json) | 23 | 7 | 6 | 2180 | [约 560](../circuits/madrid/sources/pit-lane/pit-profile.json) / 80 | 右 10、11 |
| [BAKU](../circuits/baku/circuit.json) | [2026](../circuits/baku/sources/layout/fia-2026-circuit-map.pdf) | 6003 | 2033.0 / 4058.0 | [7 / 2355](../circuits/baku/sources/layout/road-control.json) | 18 | 0 | 19 | 2402 | [329](../circuits/baku/sources/pit-lane/pit-profile.json) / 80 | 左 14、15、16、17 |
| [SINGAPORE](../circuits/singapore/circuit.json) | [2026](../circuits/singapore/sources/layout/fia-2026-circuit-map.pdf) | 4927 | 1411.1 / 3275.6 | [6 / 1723](../circuits/singapore/sources/layout/road-control.json) | 15 | 0 | 9 | 1982 | [404](../circuits/singapore/sources/pit-lane/pit-profile.json) / 80 | 左 13、14、15、16 |
| [AUSTIN](../circuits/austin/circuit.json) | [2026](../circuits/austin/sources/layout/fia-2026-circuit-map.pdf) | 5513 | 1658.0 / 3599.0 | [4 / 1433](../circuits/austin/sources/layout/road-control.json) | 17 | 1929 | 592 | 2212 | [414](../circuits/austin/sources/pit-lane/pit-profile.json) / 80 | 左 10、11、12 |
| [MEXICO CITY](../circuits/mexico-city/circuit.json) | [2026](../circuits/mexico-city/sources/layout/fia-2026-circuit-map.pdf) | 4304 | 1914.0 / 3408.0 | [4 / 2005](../circuits/mexico-city/sources/layout/road-control.json) | 17 | 1013 | 721 | 1724 | [约 370](../circuits/mexico-city/sources/pit-lane/pit-profile.json) / 80 | 右 9、10、11 |
| [SAO PAULO](../circuits/sao-paulo/circuit.json) | [2026](../circuits/sao-paulo/sources/layout/fia-2026-circuit-map.pdf) | 4309 | 1236.0 / 3179.0 | [3 / 1023](../circuits/sao-paulo/sources/layout/road-control.json) | 10 | 1117 | 840 | 1722 | [397](../circuits/sao-paulo/sources/pit-lane/pit-profile.json) / 80 | 左 5、6 |
| [LAS VEGAS](../circuits/las-vegas/circuit.json) | [2026](../circuits/las-vegas/sources/layout/fia-2026-circuit-map.pdf) | 6201 | 1693.0 / 3428.0 | [8 / 2655](../circuits/las-vegas/sources/layout/road-control.json) | 14 | 0 | 44 | 2492 | [350](../circuits/las-vegas/sources/pit-lane/pit-profile.json) / 80 | 左 14、15、16 |
| [LUSAIL](../circuits/lusail/circuit.json) | [2026](../circuits/lusail/sources/layout/fia-2026-circuit-map.pdf) | 5419 | 2073.0 / 3667.0 | [7 / 2235](../circuits/lusail/sources/layout/road-control.json) | 12 | 1246 | 13 | 2174 | [502](../circuits/lusail/sources/pit-lane/pit-profile.json) / 80 | 右 14、15、16、17 |
| [YAS MARINA](../circuits/yas-marina/circuit.json) | [2025](../circuits/yas-marina/sources/layout/fia-2025-circuit-map.pdf) | 5281 | 1234.8 / 3636.6 | [6 / 1658](../circuits/yas-marina/sources/layout/road-control.json) | 11 | 1509 | 215 | 2120 | [358](../circuits/yas-marina/sources/pit-lane/pit-profile.json) / 80 | 右 14、15、16 |

## Spa 路面与维修区

- [FIA 2026 比利时站分站图](https://www.fia.com/system/files/decision-document/2026_belgian_grand_prix_-_competition_notes_-_circuit_map_pit_lane_drawing_emergency_exits_map_and_red_zone.pdf)给出中心线长度 7,004 米。按闭环节点三维折线长度统一缩放水平坐标，保留高程，重算里程和关联标记。原三维折线长约 6,990.63 米，旧里程长 6,983.54 米。
- [SPW Wallonie 正射影像 ORTHO_LAST](https://geoservices.wallonie.be/arcgis/rest/services/IMAGERIE/ORTHO_LAST/MapServer)按赛道切线展开，导出采样约 0.2 米每像素。参考 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) 的[赛道周边](https://www.openstreetmap.org/#map=15/50.4370/5.9690)交叉核对。仅保留提取和估算的尺寸，客户端不加载影像。图层滚动更新，拍摄时间不一定与比赛同年。
- [Spa 官方场地图](https://www.spa-francorchamps.be/assets/e70cff50-ae5d-4aaa-896b-54c8a953a357/all-plan-acces.pdf)与[比利时大奖赛看台指南](https://www.spagrandprix.com/en/news/16_where-to-sit-at-the-belgian-grand-prix)用于定位看台区、维修区及通道。[FIA 2026 赛事说明第 30 条](https://www.fia.com/system/files/decision-document/2026_belgian_grand_prix_-_race_directors_competition_notes.pdf)用于校对出站口右侧开口、T2 前右墙、T5 弯心路肩后铺装和 T19 路肩渐入。
- [运行数据](../circuits/spa/circuit.json)采用[统一地表断面](#路肩外侧的地表与护墙)。原双维修区的基准宽度保存在 `road-control.json` 的 `paddockProfiles`。`alignments` 为 Les Combes 与 Bus Stop 单独描绘的墙线，按里程、X、Z 存储。路肩接地与渲染共用几何。La Source 出弯下坡右侧保留连续的铺装带，草带在铺装外缘与护墙之间逐渐展开。
- 总长匹配不代表逐点测绘。路宽、横坡、路肩断面、护墙高度、看台排数和临时设施位置仍含工程估值。没有逐点激光扫描或施工竣工图，不能据此认定局部尺寸达到实测精度。

Eau Rouge 至 Raidillon 的局部高程使用佩雷兹 2024 年比利时站第 44 圈的位置数据。处理脚本将高度对齐至赛道里程，以 30 米尺度平滑，再将局部高差约束到官方地图标高。Bruxelles 的局部 12 米路宽与 Bus Stop 路肩渐变断面采用工程估值。[原始位置样本](../circuits/spa/sources/sessions/flying/location.json) · [配准高程](../circuits/spa/sources/elevation/raidillon-profile.json)

轻量维修区路带参考赛事图的 Bus Stop 入口与 La Source 后方出口。[维修区配置](../circuits/spa/sources/pit-lane/pit-profile.json)采用 368 米限速段、80 km/h 和红牛 13 至 16 号门。路宽、车位和转播机位的具体位置仍为估算。[FIA 比利时站赛道及维修区图](https://www.fia.com/system/files/decision-document/2025_belgian_grand_prix_-_event_notes_-_circuit_map_pit_lane_emergency_exits_quarantine_zone_and_red_zones.pdf)

维修区水平中心线采用 © OpenStreetMap contributors 的 [Pit Lane（way 323851541）](https://www.openstreetmap.org/way/323851541)，数据遵循 [ODbL 1.0](https://www.openstreetmap.org/copyright)。[本地坐标](../circuits/spa/circuit.json) 中的 `pit.surfacePoints` 为按采样编号排列的 `[x,y,z]` 快车道中心线，Y 为高程。里程用于挂接计时和路段状态；La Source 内侧捷径按维修区自身弧长插值。路宽、高程和两端过渡采用工程估值。

### 空力平台与悬架几何

底板前后测点和四轮连杆顶点取自当前 RB22 社区模型，可用 `node scripts/vehicles/build-suspension-rig.mjs` 从项目 GLB 重建。装配基准按模型相对轮心下移 43 mm，并加入 0.22° 前低后高的静态倾角。该位移与实际底板离地间隙分开计算。前后翼有效面积、底板离地效率曲线、偏航灵敏度与防倾杆刚度均为模拟估值。遥测中的离地间隙、下压力和轮载为模型输出。

各站用本地地形资料的高程中位数和赛道中心线的相对高程估计海拔，斯帕直接使用赛道高程。[标准大气近似](../src/simulation/vehicle/Atmosphere.ts)给出干空气密度，再按相对于 15°C 基准场次的温差修正。固定风矢量投影至车身纵横轴，与车辆速度合成相对来流。机翼和底板使用来流的正向分量计算动压，侧向力和阻力按来流方向投影。未接入实时气象。可参考 NASA 的[大气模型](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/earth-atmosphere-equation-metric/)与[阻力方程](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/drag-equation/)。

[投影测量脚本](../scripts/vehicles/measure-aero.mjs)把已有 RB22 社区模型的不透明三角面投影到 2.5 mm 网格，重叠部分只计一次。[计算结果](../vehicles/rb22/rig/aero-projections.json)为正面 1.499 m²、侧面 3.652 m²、侧面形心在轴距中点后 0.128 m。底板用左右两条等效带计算离地间隙和滚转力矩，各距中线 0.458 m，保留平面投影的横向二阶矩。假设侧面压力均匀，以投影形心近似侧向力作用点。阻力系数、横风灵敏度和地效曲线仍需工程估计，投影本身无法给出压力分布。

### 翼面压力与烟流速度参考

采用 Ladson、Hill 与 Johnson 的 NASA TM 100526 自由转捩风洞测点，M=0.3、Re=600 万，选用迎角 0.0169° 与 10.0254°。以无量纲弦向坐标插值双面 Cp，将吸力面映射到倒置翼下方，按翼面开度混合两条曲线。附着流边缘速度用 U/U∞ ≈ √(1−Cp) 估算。模型使用整翼参考弦长，翼型、多段翼干扰、地面效应与分离尾流需要单独测量。车身与车轮配色为表面迎风方向估计。色标为无量纲压力系数。[验证工况](https://tmbwg.github.io/turbmodels/naca0012_val.html) · [原始压力测点](https://tmbwg.github.io/turbmodels/NACA0012_validation/CP_Ladson.dat)

交叉检查用 Gregory 与 O’Reilly 的 10° 上表面曲线（Re=288 万），在 Ladson 测点覆盖范围内逐点比较。22 个对照点平均绝对差为 0.426 Cp；该差值包含试验条件和前缘测点密度差异。[对照数据](https://tmbwg.github.io/turbmodels/NACA0012_validation/CP_Gregory_expdata.dat)

侧箱下切口、底板侧缘、前翼翼尖和扩散器边缘使用有限涡核近似。涡源位置、衰减长度与环量系数为展示估值，使用局部翼载、离地间隙及侧滑调制。前轮尾流方向随转向与侧滑移动，减速区削弱侧箱前缘的有效来流。可视化中的烟来自虚拟示踪剂。机制参考 [Formula 1 对侧箱与底板前缘的技术分析](https://www.formula1.com/en/latest/article/tech-analysis-why-audis-new-look-bodywork-in-bahrain-got-people-talking.6zWbwADblkDxwOpH0nHPYz) 和 [Knowles 等的前轮近尾流实验](https://doi.org/10.1177/0954407013491903)。

### 连续弯寻优与消耗模型

八组评估覆盖 T1、T2–T4、T5–T7、T8–T9、T10–T11、T12–T14、T15–T17、T18–T19。每组联合采样三个入弯位置、三个弯心时机和三个出弯位置，按出口直道计时门的总耗时排序。当前圈的获选路径与制动色带使用同一组规划数据。候选策略仍在后台进行比较，场景只显示获选走线。

电量消耗与轮胎磨损默认关闭。模拟器按 [FIA 2026 技术规则第 19 版 C5.2.7–12](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_c_technical_-_iss_19_-_2026-06-25.pdf#page=65) 的干地常规工况设置电机上限。可用电量窗口为 4 MJ，每圈基础回收上限为 8.5 MJ，电功率上限为 350 kW，电机曲轴等效扭矩上限为 500 N·m。起步达到 50 km/h 后才允许部署。常规部署功率从 290 km/h 开始递减，345 km/h 归零。未模拟超车特例、分站限功率路段和赛事临时调整的回收额度。湿地和积水把电机可用助力分别乘以 0.70 和 0.50，并在行驶中关闭直道模式。这两个比例及统一关闭策略由模拟器设定，不代表 FIA 逐站发布的限制。

[动力单元](../src/simulation/vehicle/Gearbox.ts)按 [FIA C5.2.3–4](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_c_technical_-_iss_19_-_2026-06-25.pdf#page=65)计算燃料能量流量上限，单位为 MJ/h，取 3000 和 165 + 0.27 × 转速（rpm）中较小的值。假设峰值热效率为 48%，对应约 400 kW 的内燃机机械功率上限。[F1 官方对起步的说明](https://www.formula1.com/en/latest/article/explained-why-race-starts-will-be-different-in-2026.7ADR4zkfl299T7i3ZYVTYK)用于确定涡轮响应的方向。增压上升时间常数按转速取 0.13–0.45 秒，换挡 65 ms 内最大扭矩衰减 14%，电驱效率 93%，回收效率 88%，这些均为模型假设。电量变化以实际后轴转动做功为依据。回收不足的制动力由摩擦制动承担，摩擦制动功的 3.5% 以 14 秒时间常数向轮胎传递，作为简化的轮辋传热估值。

[总传动比复算脚本](../scripts/vehicles/calibrate-gearing.mjs)读取 21 站本地 2026 年 OpenF1 遥测，示例见[墨尔本数据来源](../circuits/melbourne/sources/sessions/source.json)。保留相邻三帧同挡、转速超过 5500 rpm 且车速超过 45 km/h 的样本，用发动机角速度乘后轮半径再除以车速。3 号车至少 20 个样本时取本车中位数。1、3 挡分别只有 0、7 个样本，改用每站至少 3 个样本的站内中位数，再跨站取中位数。结果包含轮胎滑移和有效半径误差，无法据此确认原厂齿数。

[四轮模型](../src/simulation/vehicle/LateralDynamics.ts)逐轮分配纵向与横向抓地力。[TUM 通用赛车配置](../references/vehicle-dynamics/TUM_racecar.ini)提供滚阻系数起点 0.013。轮速、胎压、轮载、配方和松散地面会改变行驶阻力。轮胎使用带饱和及峰后衰减的滑移近似，相关概念见[纵向滑移与轮胎力](https://www.mathworks.com/help/sdl/ref/tiremagicformula.html)。[Pirelli 公布的 2026 配方](https://press.pirelli.com/pirelli-reveals-2026-f1-tyres-a-fresh-logo-design-and-new-compounds/)按分站选择。平台用红、黄、白模拟三种相对干胎等级，用绿、蓝模拟半雨胎和全雨胎，温度窗口、压力响应、磨损和抓地力曲线均为工程估值。未使用车队实测轮胎台架数据。

- Brembo 2025 Spa 数据中 T1、T5、T18 峰值减速度分别为 4.6、4.7、4.7G，制动距离分别为 117、93、114 米。来源 [Brembo Spa 制动表](https://brem-p-001.sitecorecontenthub.cloud/api/public/content/570dbacfd321487ea315d58fe477b029?v=54dc7ca7)。
- Mercedes 的说明给出 Spa 总高差约 102 米，Eau Rouge 压缩段约 3G 垂向载荷。现有路带高差约 97 米，逐点倾角字段为零，需要带地理坐标的测绘资料进一步校准。来源 [Mercedes 赛道高程说明](https://www.mercedesamgf1.com/news/the-impact-of-track-elevation-in-f1)。
- 新增 150/100/50 米提示牌按本地弧长定位，弯道参考站点为估算。直道模式牌使用车辆主动翼相同的区间函数，表示系统允许区间，实际展开仍受维修区状态与制动控制。

### 方向盘屏显与车手视线

LCD 信息层级参考实车方向盘照片；PCU 硬件能力参考 [McLaren Applied PCU-8D](https://cdn.mclarenapplied.com/media/Catalogue/PCU-8D.pdf)。屏显为本平台的实时遥测页，未采用未经核实的车队内部代码。ERS 来自动力系统，制动平衡与制动力分配共用参数，四轮温度和胎压取自轮胎模型。

T-Cam 外壳从现有 GLB 分离，保留原模型的颜色、贴图与材质；镜头放在提取外壳最前端前方 12 mm，车载视角隐藏该外壳。头盔眼位按现有座舱几何定位，在弹簧车身坐标内为 (0, 0.46, 0.42) m，垂直视场角 70°，机位配置见 `vehicles/rb22/rig/cameras.json`。前向、侧向惯性与弯心注视采用有限幅值、平滑响应的视觉模型，不是车手生理测量值。

烟流使用四轮实模半径、轴向宽度与当前轮轴方向建立有限圆柱距离边界，车身与四组活动翼使用从实模预烘焙的 25 mm 距离场查询，活动翼边界独立跟随转轴；着色器为烟带宽度提供补充遮挡。绕流、翼面上洗、轮胎尾流与涡核仍由降阶流场近似驱动，不等同于 RB22 整车 CFD 标定。

车辆灯光参考 FIA 2026 技术规则 Issue 21 的 C14.3、C14.7，详细控制规格指向 FIA-F1-DOC-025/026。公开说明介绍了尾灯能量警示与后视镜侧向安全灯用途。本项目按交互需求采用 2 Hz 慢闪、4 Hz 快闪的展示参数，并为出场、回场和无效圈提供前后同步警示。[FIA 技术规则](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_c_technical_-_iss_21_-_2026-10-19.pdf) · [F1 官方灯光说明](https://www.formula1.com/en/latest/article/explained-what-do-the-new-lights-on-f1-cars-mean.2W9KyVqIpHgZAvKqJXxAEM)

## 全赛道资料归档

2026-11-28 完成 24 站资料分类归档。每站均使用 `circuits/<目录名>/sources/`，包含 `layout`、`elevation`、`annotations`、`pit-lane`、`sessions` 五类；各类 `source.json` 逐文件记录来源 URL、资料年份及 SHA-256，根索引记录年份选择顺序。

- 平面与比赛规则证据：F1 官方赛道参数、FIA 分站赛道图、维修区图与可获取的赛事说明。FIA 原件保留完整图示；`fia-map-index.json` 提取可读取的分段长度、计时门和直道模式标记，`fia-pit-index.json` 索引维修区图页及限速标识。PDF 页坐标不当作赛道米制坐标。
- 注记与地形：MultiViewer 按年份的计时坐标、弯号与分段，OSM 维修区道路，以及与经纬度逐点对应的 DEM 高程锚点。保留历史建模输入，不以新归档覆盖它们。DEM 测量年份不明时记为 `null`，与资料获取日期分开。
- 场次：OpenF1 已结束场次的圈表、有效参考圈、分段、进站、车辆遥测和位置样本。参考圈筛选要求非出站圈、完整三段且分段之和与单圈用时一致；所选参考圈不等同于赛道纪录。

资料按维度优先采用 2026，其次 2025 → 2024 → 2023。巴林按项目指定使用 **2025 萨基尔**，不混用其他赛道的 2026 赛事资料。吉达及亚斯码头此次采用 2025 赛事资料；摩纳哥保留 2026 圈表与车辆数据，同时补存有位置样本的 2025 参考圈。马德里采用 FIA 2026 图与 OpenF1 场次，未将不可用的 MultiViewer 接口伪装成已取得资料。巴林、吉达、亚斯码头的部分扫描版图纸未自动提取完整数值，原始图纸已归档，索引中相应字段留空。

[巴林资料索引](../circuits/bahrain/sources/source.json) · [Spa 资料索引](../circuits/spa/sources/source.json) · [24 站目录](../circuits/catalog.json)

此次来源更新仅写入资料库；运行时 `circuit.json`、3D 几何生成、驾驶参数与赛道计时门均保持原值。

### 轮胎配方与主动翼连杆

[配方表](../src/simulation/vehicle/TyreCompound.ts)由实时动力学与后台走线规划共用，以软胎为基准。开启磨损时，参考[倍耐力加热毯说明](https://press.pirelli.com/russell-secures-pole-in-a-thrilling-qualifying-session/)，干胎和半雨胎以 70°C、全雨胎以 40°C 起步。加热毯设定仅用作初始温度近似。新胎初始表压统一设为 160 kPa，清除磨损和平斑，保留轮速和轮胎相位。滑移加热胎面，滚动变形和轮辋传热主要加热胎体，胎面与胎体交换热量。以胎体温度近似胎内气体温度，按绝对温度和绝对压力计算热态胎压。

[倍耐力轮胎介绍](https://www.pirelli.com/tyres/en-gb/motorsport/car/formula-1)用于区分潮湿和积水工况下的适用配方。[水膜模型](../src/simulation/vehicle/Conditions.ts)按车速、胎压、磨损和排水能力削弱接触力，并增加排水阻力和接地散热。0.28 mm 和 1.15 mm 是全场均一的模拟水深，未使用逐弯实测水深。侧壁色环和程序生成的沟槽用于识别配方，不对应厂商花纹扫描。

主动翼构型依据 [FIA 2026 技术规则 Issue 21](https://www.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_c_technical_-_iss_21_-_2026-10-19.pdf) C3.10.10 与 C3.11.6：前翼采用左右对称的双襟翼组件，绕各侧前缘轴减小迎角；后翼活动翼片保持内部几何关系，绕同一横轴转动。后翼转轴位于组件后半部，打开时前缘抬起、翼片整体收平，匹配用户提供的 RB22 正面开闭参考图。开角从当前模型弦线估算，前翼约 22°、后翼约 36°；沿用 300 ms 平滑过渡。

`scripts/vehicles/build-wing-rig.py` 从 GLB 连通面提取完整翼片、附着小件、作动杆与材质层。前翼翼间支架与后翼翼间连接件使用完整刚体旋转，保持长度与截面；鼻锥和尾翼壳体连接杆保留固定安装端，沿轴向适配活动端。距离场由同一份转轴与三角面归属配置重新烘焙。

### 烟流来流与车底扩散

相对来流叠加车身横摆产生的局部速度（角速度与距重心距离的乘积），车底两侧根据来流方向产生不同的流速与偏移；主动翼按对应组件转轴转换距离场，避免翼片打开后仍留下闭合位置的排斥边界。偏航造成翼面压力、载荷与涡流不对称的趋势参考 [Roberts 等，2015，地效翼片偏航风洞研究](https://journals.sagepub.com/doi/10.1177/0954407015596274)。本文仅用于定性趋势参考，项目中的幅值沿用降阶展示模型。

烟束数量不变，使用固定非均匀上游入口、连续时间相位与高斯羽化；车底宽度同时受底板边缘、中央木板和实际离地间隙限制。几何求解在后台线程按最高 8 Hz 执行，前端逐帧插值；64 束烟流使用非均匀截面、双层高斯烟带及连续噪声浓度扩散。模型载入时只预热一次完整路径，开启时使用常驻缓冲区并在 150 ms 内渐显；关闭后停止持续求解。生产流场不再叠加旧椭球排斥包络或将入口强制推到轮胎外侧；底板边缘采样合并低位车壳并补齐仅采到中央木板的断行，路径使用连续宽度边界，烟带不再逐顶点吸附高度场栅格。实模回归检查左右侧射线首个车壳交点与距离场的误差小于 5 cm，并检查直行及双向侧滑下的流线连续性。距离场由 `scripts/vehicles/build-airflow-boundary.py` 生成，分离静态车身及四组活动翼，轮胎仍使用实时轮轴与有限圆柱边界。

### 头盔外形与雨灯

[头盔外壳](../src/scene/vehicle/DriverHelmet.ts)参考 [Bell HP77 EVO-IV 的面罩支点、下巴导流边和后扰流板](https://www.bellracing.com/p/hp77-evo-iv/)，根据本车眼位独立构建截面和涂装。它是匿名车手的外观模型，尺寸未经厂商校核。雨灯的位置取自车模中央灯和两端板发光面的包围盒。参考用户提供的雨战照片调整亮芯、空气散射及湿地尾流颜色。光强和水雾抬升为视觉近似。

### 头盔视角转头范围

[HANS 官方 FAQ](https://www.hansdevice.com/faq/)说明滑动系带允许驾驶员左右观察，并未给出统一的驾驶转头角度。当前座舱采用左右 55°、向上 18°、向下 30°的保守模拟限位，侧转时进一步缩小俯仰范围；这些是交互调校参数，非 FIA 规定或车手实测关节范围。鼠标输入只控制眼位朝向，不移动机位或改变驾驶决策。

### 雨景与镜片

画面对照采用[英特拉格斯雨战第一视角](https://www.bilibili.com/video/BV1eaWE6qEWq/)和[雨战头盔视角](https://www.bilibili.com/video/BV1fDEV6nEmZ/)。用它们判断近处水滴失焦、镜片上的残留和远景对比度变化。视频仅作视觉参考，项目不包含视频帧。

[镜片状态](../src/scene/camera/LensRain.ts)使用 Three.js 的 [GPUComputationRenderer](https://threejs.org/docs/pages/GPUComputationRenderer.html) 交替写入两张状态纹理，保留水滴位置、尺寸和寿命。水滴高度叠加、折射与离焦参考 [Codrops 的雨滴实验](https://tympanus.net/codrops/2015/11/04/rain-water-effect-experiments/)。[湿柏油](../src/scene/environment/WetRoad.ts)与[反射](../src/scene/camera/WetOptics.ts)参考 [Sébastien Lagarde 对动态降雨与湿表面的分析](https://seblagarde.wordpress.com/2013/01/03/water-drop-2b-dynamic-rain-and-its-effects/)，将大范围湿润和小块积水分别处理。屏幕外的反射用天空亮度近似。

[汽车表面水滴与气流研究](https://www.jstage.jst.go.jp/article/jsaeijae/6/4/6_20154066/_article/-char/en)和[风与重力作用下的水滴脱附研究](https://arxiv.org/abs/2009.04059)用于选择需要考虑的力。头盔采用倾斜双曲率面近似，按落点计算切向气流、惯性、重力及附着。面罩曲率、各天气风速区间、车漆挂水与污物沉积速率均为实时渲染的工程估值。没有直接套用其他试验表面的材料常数。

雨量、轮载、轮速和相对来流来自当前工况与车辆状态。水滴附着阈值、喷雾扩散、光学散射及能见度为经验参数。单车场景只生成本车甩水，未模拟跟随另一辆赛车时的水雾。

[实时雨景渲染研究](https://advances.realtimerendering.com/s2006/Tatarchuk-Rain.pdf)用于参考近景雨线、撞击和水面响应的分层处理。镜片上的落点独立采样，铺展、附着和脱离的时间尺度为模拟值。按 Three.js [FilmPass](https://threejs.org/docs/pages/FilmPass.html) 的思路将轻微亮度颗粒合入镜头处理，随模拟时间暂停。

### 赛道近景材质

参考 [Blind Crest](https://github.com/zavrenn/blind-crest) 的路表细节与受光层次，在本项目的骨料、粗糙度和法线贴图上组合车辆制动区、积胶带、铺装接缝及路肩掉漆。路面接缝和磨耗为视觉模拟，不改变轮胎接触几何。

[本地资源](../public/materials/)来自 Poly Haven，[许可为 CC0](https://polyhaven.com/license)。各站共用原始 1K JPEG，共 11 张，颜色纹理按 sRGB 解码，高度、法线和粗糙度使用线性数据。

| 用途 | 素材和作者 | 使用通道 |
| --- | --- | --- |
| 主路、维修道、标线和缓冲区 | [Clean Asphalt](https://polyhaven.com/a/clean_asphalt) · Dimitrios Savva | 颜色、高度、OpenGL 法线 |
| 护墙、路肩和维修区铺装 | [Rough Concrete](https://polyhaven.com/a/rough_concrete) · Dimitrios Savva | 颜色、OpenGL 法线 |
| 路肩漆面和防撞墙蒙皮 | [Painted Concrete 02](https://polyhaven.com/a/painted_concrete_02) · Rob Tuytel | 粗糙度 |
| 护栏、金属支柱和卷帘门 | [Corrugated Iron 02](https://polyhaven.com/a/corrugated_iron_02) · Sergej Majboroda、Jenelle van Heerden | 粗糙度 |
| 砂石床 | [Gravel Floor 02](https://polyhaven.com/a/gravel_floor_02) · Dimitrios Savva、Jenelle van Heerden | 颜色、OpenGL 法线 |
| 草地和沙地 | [Grass Ground](https://polyhaven.com/a/grass_ground)、[Sand 03](https://polyhaven.com/a/sand_03) · Charlotte Baglioni | 颜色 |

[材质实现](../src/scene/environment/TrackMaterials.ts)在 Three.js [MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html) 上沿用各站的路面几何与色板，将样本的明暗、法线和粗糙度映射到相应表面。接缝、污迹、橡胶转移和漆面磨损由着色器生成。局部积水使用合成的低洼分布，各站均未进行现场扫描或逐弯排水测量。

[固定设施投影](../src/scene/environment/TrackShadows.ts)分两级缓存 1536 × 1536 的光源深度。近层和远层分别覆盖约 122 米、480 米宽的区域，沿光源纹素对齐，独立刷新并按视距混合。墙脚遮蔽根据实际截面计算，参考 [GDC 关于接触遮蔽的介绍](https://gdcvault.com/play/1015532/Ambient-Occlusion-Fields-and-Decals)。表面颜色、法线和阴影都不改变轮胎接触高度或碰撞范围。
