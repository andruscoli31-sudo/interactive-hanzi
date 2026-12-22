# Fonti dei contenuti

Interactive Hanzi non copia i contenuti: raccoglie dai feed ufficiali titolo, breve estratto, indirizzo dell'immagine, editore e link, e apre l'originale. I video si guardano nel player ufficiale di YouTube o Bilibili, i podcast dall'indirizzo audio pubblicato nel feed dall'autore. Il testo completo di un articolo c'è solo se lo incolla l'utente, e resta nel suo account.

La raccolta è `scripts/catalogo.mjs`, eseguita da GitHub Actions ogni 4 ore (`.github/workflows/deploy.yml`). Il risultato (`public/data/catalogo.json`) non è versionato, perché contiene titoli ed estratti delle testate. Le fonti sono in `catalogo/fonti.json`.

## Dati e strumenti usati

| Che cosa                             | Da dove                                                | Licenza                                                                                                     |
| ------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Dizionario                           | CC-CEDICT (MDBG)                                       | CC BY-SA 4.0, citato in ogni scheda di parola; il file derivato `public/dict/cedict.tsv` resta CC BY-SA 4.0 |
| Livelli HSK 3.0                      | complete-hsk-vocabulary                                | MIT                                                                                                         |
| Divisione in parole                  | jieba-wasm                                             | MIT                                                                                                         |
| Tradizionale e semplificato          | OpenCC (opencc-js)                                     | MIT e Apache 2.0                                                                                            |
| Pinyin di riserva                    | pinyin-pro                                             | MIT                                                                                                         |
| Poesie Tang e Song                   | testi di pubblico dominio                              | pubblico dominio; traduzioni scritte con AI per questa app                                                  |
| Letture graduate, storie dei chengyu | scritte con AI per questa app                          | originali, dichiarate come tali nell'app; non rilette da madrelingua                                        |
| Testi delle canzoni                  | LRCLIB, chiesti dal dispositivo dell'utente            | restano dei titolari: non sono nel repository                                                               |
| Caratteri tipografici                | Newsreader, Figtree, Inter, Noto Serif SC, LXGW WenKai | SIL Open Font License 1.1                                                                                   |
| Suoni                                | generati dal codice (`src/audio/suoni.ts`)             | originali                                                                                                   |
| Icone                                | Lucide                                                 | ISC                                                                                                         |

## Notizie: più orientamenti, editore sempre indicato

Ogni notizia mostra la testata. Il paese e l'orientamento sono annotati in `catalogo/fonti.json`.

| Testata        | Paese | Note                               |
| -------------- | ----- | ---------------------------------- |
| BBC 中文       | UK    | servizio pubblico britannico       |
| DW 中文        | DE    | servizio pubblico tedesco          |
| RFI 法广       | FR    | servizio pubblico francese         |
| 中新网 文化    | CN    | agenzia statale cinese             |
| 中新网 国际    | CN    | agenzia statale cinese             |
| 中新网 生活    | CN    | agenzia statale cinese             |
| 中央社 文化    | TW    | agenzia nazionale di Taiwan        |
| 中央社 生活    | TW    | agenzia nazionale di Taiwan        |
| ABC 中文       | AU    | servizio pubblico australiano      |
| 纽约时报中文网 | US    | quotidiano privato statunitense    |
| 自由亚洲电台   | US    | finanziata dal governo USA         |
| 端传媒         | SG    | indipendente, in parte a pagamento |
| 报导者         | TW    | non profit indipendente            |
| 奇客 Solidot   | CN    | testata tecnologica                |
| 泛科学 PanSci  | TW    | divulgazione scientifica           |

## Fonti attive: 221

118 video, 21 musica, 63 podcast, 15 notizie, 4 blog. Verificate il 22 dicembre 2026 chiedendo il feed a ciascuna.

### Video

| Fonte                                 | Argomento   | Livello | Pagina                                                   |
| ------------------------------------- | ----------- | ------- | -------------------------------------------------------- |
| CCTV纪录 CCTV Documentary             | documentari | B2–C1   | https://www.youtube.com/channel/UCAYkj2Fz9EvAe2fGJEGMXnQ |
| 舌尖上的中国 A Bite of China          | documentari | B2–C1   | https://www.youtube.com/channel/UCq9R_DkXJbDC9omoIPnMk9g |
| 國立故宮博物院 National Palace Museum | storia      | B2–C1   | https://www.youtube.com/channel/UCk-ctCMSDyiOAZdAG0Qw_HA |
| Thinking in Chinese                   | impara      | B1–B2   | https://www.youtube.com/channel/UCSeLePtOn5gRVpkE0yxOHsg |
| 小约翰可汗                            | storia      | B2–C1   | https://www.youtube.com/channel/UCAeIZxbLS06qOpBTAGT1qxA |
| 故事 StoryStudio                      | storia      | B2–C1   | https://www.youtube.com/channel/UCjzvbmgnDThBvppKFutlqag |
| Chloe Chinese Class                   | impara      | A1–B1   | https://www.youtube.com/channel/UCxOhdldi9RED-8zi6EWxp_w |
| CCTV百家讲坛 Lecture Room             | storia      | B2–C1   | https://www.youtube.com/channel/UCQH_AXSKJ5qUp1CXW3044sg |
| 台灣吧 Taiwan Bar                     | storia      | B2–C1   | https://www.youtube.com/channel/UCRNsHFT7BFoAPBcuAa5sgEQ |
| MandarinBean                          | impara      | A1–B1   | https://www.youtube.com/channel/UCDGT00hxfI15N4-p_gHgtNg |
| 史图馆 Histodome                      | storia      | B2–C1   | https://www.youtube.com/channel/UCqVd0cpvMnzigYTeyMYCq2w |
| Mandarin Click                        | impara      | A1–B1   | https://www.youtube.com/channel/UCcvTOgUiplI80SPR73ogCEQ |
| 联合早报 zaobao                       | notizie     | B2–C1   | https://www.youtube.com/channel/UCrbQxu0YkoVWu2dw5b1MzNg |
| CCTV电视剧 CCTV Drama                 | cinema      | B1–C1   | https://www.youtube.com/channel/UC7Vl0YiY0rDlovqcCFN4yTA |
| China Zone 剧乐部                     | cinema      | B1–C1   | https://www.youtube.com/channel/UC0jYsshDZfOBZC9nIJn94Cg |
| iQIYI 爱奇艺                          | cinema      | B1–C1   | https://www.youtube.com/channel/UCUhpu5MJQ_bjPkXO00jyxsw |
| 优酷华语剧场 Youku Chinese Drama      | cinema      | B1–C1   | https://www.youtube.com/channel/UCvj3DtAqbx12PPHL6IVdhiA |
| 纪实说                                | documentari | B2–C1   | https://www.youtube.com/channel/UC9zs6wZpy_V3XfynMh8pQmw |
| 志祺七七                              | vita        | B1–C1   | https://www.youtube.com/channel/UCiWXd0nmBjlKROwzMyPV-Nw |
| 美食作家王刚 Chef Wang                | cucina      | B1–C1   | https://www.youtube.com/channel/UCg0m_Ah8P_MQbnn77-vYnYw |
| Made By Bilibili                      | animazione  | B1–C1   | https://www.youtube.com/channel/UCQFyMGc6h30NMCd6HCk0ZPA |
| HOOK                                  | vita        | B1–C1   | https://www.youtube.com/channel/UCbIJeyl_va8MG2xx0q4Uobg |
| 小猪佩奇 Peppa Pig 中文官方           | bambini     | A1–A2   | https://www.youtube.com/channel/UCRi0sw4PDw-C2C7fS9hrx5Q |
| Speak Chinese with Da Peng 大鹏说中文 | impara      | B1–C1   | https://www.youtube.com/channel/UCNmZr4WBw71bdJYjaycLodA |
| Story Learning Chinese with Annie     | impara      | A1–B1   | https://www.youtube.com/channel/UCa2MkPgQHW7hZC9E8xBk6fQ |
| 影视飓风 MediaStorm                   | tecnologia  | B2–C1   | https://www.youtube.com/channel/UC2cRwTuSWxxEtrRnT4lrlQA |
| 滇西小哥 Dianxi Xiaoge                | cucina      | B1–C1   | https://www.youtube.com/channel/UCQG_fzADCunBTV1KwjkfAQQ |
| 极客湾 Geekerwan                      | tecnologia  | B2–C1   | https://www.youtube.com/channel/UCeUJO1H3TEXu2syfAAPjYKQ |
| 李永乐老师 Li Yongle                  | scienza     | B2–C1   | https://www.youtube.com/channel/UCvNxfitQbWkmLuCd44UfrYQ |
| papi酱                                | commedia    | B2–C1   | https://www.youtube.com/channel/UCgHXsynhD8GxbFcNlPEn-_w |
| 七年环球 7 Years Travel               | viaggi      | B1–C1   | https://www.youtube.com/channel/UCnP5Ty_aD7aVsZSRgnn1E7A |
| 小高姐的 Magic Ingredients            | cucina      | B1–C1   | https://www.youtube.com/channel/UCCKlp1JI9Yg3-cUjKPdD3mw |
| 小鹿Lawrence                          | viaggi      | B2–C1   | https://www.youtube.com/channel/UCPsmetP1p137YfTBpvA7mng |
| Alison Mandarin                       | impara      | A1–B1   | https://www.youtube.com/channel/UC5nodRZ4XwjIT4kO_DSi2ZQ |
| Chinese Mandarin Cherry               | impara      | A1–B1   | https://www.youtube.com/channel/UCN9Otl_f67SWjW5S_YLcSXg |
| Chinese Fairy Tales 中文童话          | bambini     | A1–A2   | https://www.youtube.com/channel/UCZh0I81cEMmC6MOk4WM8foA |
| Dashu Mandarin 大叔中文               | impara      | B1–C1   | https://www.youtube.com/channel/UCfsNycNoClXZA1FuUJSGT0w |
| Learn Chinese Through Podcast         | impara      | A1–B1   | https://www.youtube.com/channel/UCI8Liuxdz6UPv5rgMskfwPg |
| Skritter                              | impara      | A1–B1   | https://www.youtube.com/channel/UCjgfULWh8BVpW4kebqEr91w |
| 8world                                | notizie     | B2–C1   | https://www.youtube.com/channel/UCUqUtr0w-K8W4AfpbHiYSaQ |
| BBC News 中文                         | notizie     | B2–C1   | https://www.youtube.com/channel/UCb3TZ4SD_Ys3j4z0-8o6auA |
| CCTV 中国中央电视台                   | notizie     | B2–C1   | https://www.youtube.com/channel/UCcLK3j-XWdGBnt5bR9NJHaQ |
| CCTV中文 (CCTV-4)                     | notizie     | B2–C1   | https://www.youtube.com/channel/UCnAsZ46UTeFEgwOEwMezngQ |
| DW 中文                               | notizie     | B2–C1   | https://www.youtube.com/channel/UC99XkAM3Y82ONvdpwUYmOZg |
| RFI 华语                              | notizie     | B2–C1   | https://www.youtube.com/channel/UCg0NEYEic019u0gp5UwRFmQ |
| TVBS NEWS                             | notizie     | B2–C1   | https://www.youtube.com/channel/UC5nwNW4KdC0SzrhF9BXEYOQ |
| 三立新聞 SETN                         | notizie     | B2–C1   | https://www.youtube.com/channel/UCIU8ha-NHmLjtUwU7dFiXUA |
| 差评君                                | tecnologia  | B2–C1   | https://www.youtube.com/channel/UCqlQ5ErufqtQUhkuKj1xngg |
| 开讲啦 The Voice                      | scienza     | B2–C1   | https://www.youtube.com/channel/UCtPo9-DDJNZWFsbzvaPGuZw |
| 蒼藍鴿的醫學天地                      | scienza     | B2–C1   | https://www.youtube.com/channel/UCUn77_F5A65HViL9OEvIpLw |
| China Huace TV 华策影视               | cinema      | B1–C1   | https://www.youtube.com/channel/UCAMrnDQlsPnrScHun5PgrXw |
| MangoTV Mystery 芒果TV推理宇宙        | cinema      | B1–C1   | https://www.youtube.com/channel/UCKm7iuaBY41nzqIk6J8eX0g |
| Mediacorp Drama                       | cinema      | B1–C1   | https://www.youtube.com/channel/UCnUQ8urh9t0vlHluTJdVLTg |
| iQIYI LifeShow                        | commedia    | B2–C1   | https://www.youtube.com/channel/UCQUtD6-bWjvVZyv6CYxBBwQ |
| 东方卫视 Dragon TV                    | commedia    | B2–C1   | https://www.youtube.com/channel/UCJ06BguWKS5GJsEue7u79PQ |
| 中国好声音 Sing! China                | commedia    | B2–C1   | https://www.youtube.com/channel/UCTmSp0HNi-NVxFinOsp1O4g |
| Happy Night Live 笑口常开             | commedia    | B2–C1   | https://www.youtube.com/channel/UCeepJ7g6Us3Vt-H6dllF5rQ |
| 德云相声社 Deyun Crosstalk            | commedia    | B2–C1   | https://www.youtube.com/channel/UCQxikYvT9VtTHYwZAi87PgA |
| 德云社TV                              | commedia    | B2–C1   | https://www.youtube.com/channel/UCPBtCCuQaswRFuoCUhA37mg |
| 蔡阿嘎                                | commedia    | B2–C1   | https://www.youtube.com/channel/UCPwxSX0DYDMQxCvgfeVDv_g |
| 黃氏兄弟                              | commedia    | B2–C1   | https://www.youtube.com/channel/UCV_S2S-Zs8LeuJxK-T3RQQg |
| YOUKU DOCUMENTARY 优酷纪实            | documentari | B2–C1   | https://www.youtube.com/channel/UClrB06PsOMunWlRUe7k9m9w |
| 阿滴 RayDu                            | vita        | B1–C1   | https://www.youtube.com/channel/UCeo3JwE3HezUWFdVcehQk9Q |
| 千千進食中                            | cucina      | B1–C1   | https://www.youtube.com/channel/UC9i2Qgd5lizhVgJrdnxunKw |
| 好味小姐 Lady Flavor                  | cucina      | B1–C1   | https://www.youtube.com/channel/UCOz7W0VH--2WlqAE_3jtL4w |
| 大陸尋奇                              | viaggi      | B1–C1   | https://www.youtube.com/channel/UCXyzhBy7PVhd3JKyIB6ebEw |
| 寶島神很大                            | viaggi      | B1–C1   | https://www.youtube.com/channel/UC_s7aCmBPjzMUOgS0gcAf8g |
| 愛玩客 iWalker                        | viaggi      | B1–C1   | https://www.youtube.com/channel/UCX2914i1K-kGbgg1ZrLKDSQ |
| 食尚玩家 Super Taste                  | viaggi      | B1–C1   | https://www.youtube.com/channel/UC00wMIWR48SYidE6jmpL7Qg |
| Douluo Theater 斗罗剧场               | animazione  | B1–C1   | https://www.youtube.com/channel/UC99ylcEAEH82gQLl4pHSgng |
| Tencent Video Animation               | animazione  | B1–C1   | https://www.youtube.com/channel/UCdpiId0eJGnnIvfhpbJIM1w |
| Yuewen Animation                      | animazione  | B1–C1   | https://www.youtube.com/channel/UCM5qb75ErC1JMmdgWjN8HJA |
| CoComelon 中文                        | bambini     | A1–A2   | https://www.youtube.com/channel/UC9oCMwabf-4jTTC3GN4hjew |
| 喜羊羊與灰太狼 Pleasant Goat          | bambini     | A1–A2   | https://www.youtube.com/channel/UCbELDDHGqMbjsA_4Kyd7vMw |
| 大耳朵TV (大耳朵图图)                 | bambini     | A1–A2   | https://www.youtube.com/channel/UCD_cg9Tak9SvlPHRsWxUIpA |
| 寶寶巴士 BabyBus 中文                 | bambini     | A1–A2   | https://www.youtube.com/channel/UCttafJi4SCirZhlxsxISbyA |
| 熊出没 Boonie Bears                   | bambini     | A1–A2   | https://www.youtube.com/channel/UCexhmwhQ2zmBDt2Q6qM3hdg |
| 豬豬俠 GG Bond                        | bambini     | A1–A2   | https://www.youtube.com/channel/UCZEAp9eums1QhETaNVp9wvg |
| 貝樂虎 Barry Tiger                    | bambini     | A1–A2   | https://www.youtube.com/channel/UCg7ABWP7MUYBWkY0vBtVJwA |
| Chinese Daily Podcast                 | impara      | A1–B1   | https://www.youtube.com/channel/UCyYT-HdG1FXua6_vwyXNqhg |
| Little Fox Chinese                    | impara      | A1–A2   | https://www.youtube.com/channel/UCipQJmg3yqouy6MRtPv_0Bg |
| Yimin Chinese 亦敏中文                | impara      | B1–C1   | https://www.youtube.com/channel/UCTwUbtaSPl13qpT6sKB3dwA |
| Joeman                                | tecnologia  | B2–C1   | https://www.youtube.com/channel/UCPRWWKG0VkBA0Pqa4Jr5j0Q |
| 老饭骨 Lao Fan Gu                     | cucina      | B1–C1   | https://www.youtube.com/channel/UCBJmYv3Vf_tKcQr5_qmayXg |
| ChineseClass101                       | impara      | A1–A2   | https://www.youtube.com/channel/UCJhnlRY-oKpanPGSvL8Ml8Q |
| ShuoshuoChinese 说说中文              | impara      | A1–B1   | https://www.youtube.com/channel/UC_Aiv9xguPQxZ6msnNoz3HQ |
| zhuzhuliving 珠猪健康                 | scienza     | B2–C1   | https://www.youtube.com/channel/UCldA-AURnCp_dcdTEW7gevg |
| 华农兄弟                              | cucina      | B1–C1   | https://www.youtube.com/channel/UCjEGRKDfUOel8Hp9Iumw5NQ |
| Zaza in China                         | viaggi      | A1–B1   | https://www.youtube.com/channel/UCgWzUjKQukhhAHwVv3dqGgQ |
| 旅遊真台灣 Lena & Patrick             | viaggi      | B1–C1   | https://www.youtube.com/channel/UC0YAgB-kCdyxBX1lB-oS7cg |
| Learn Chinese Online                  | impara      | A1–A2   | https://www.youtube.com/channel/UCYqtl651AtrH3Ys5OK-DbbA |
| TeaTime Chinese 茶歇中文              | impara      | B1–B2   | https://www.youtube.com/channel/UCd62LH5bViDMIiPYhwcJXVQ |
| TESTV                                 | tecnologia  | B2–C1   | https://www.youtube.com/channel/UC9v3JGut2Z1PxrXEpGzgEAA |
| 老师好我叫何同学 HTX Studio           | tecnologia  | B2–C1   | https://www.youtube.com/channel/UCP5Kd0smdWe9H_bDH-73c6Q |
| MickeyworksTV                         | vita        | B1–C1   | https://www.youtube.com/channel/UCpzx9sMpCwKP_xTwoYZx7lA |
| Grace Mandarin Chinese                | impara      | A1–B1   | https://www.youtube.com/channel/UCC_fdR7zZ_5SU--xuOrEdKw |
| Taiwanese Mandarin With Miss Lin      | impara      | A1–B1   | https://www.youtube.com/channel/UCXYZ2Xk6JsJccQFwDsTkgyQ |
| 周六野 Zoey                           | vita        | B1–C1   | https://www.youtube.com/channel/UC-PTZe2Nx-Pozlmi1o3vSyQ |
| 一席 YiXi                             | scienza     | B2–C1   | https://www.youtube.com/channel/UCKFB_rVEFEF3l-onQGvGx1A |
| Yoyo Chinese                          | impara      | A1–B1   | https://www.youtube.com/channel/UCSJyGe2H0C9q6QH0-hH04zw |
| 阿星探店 Chinese Food Tour            | cucina      | B1–C1   | https://www.youtube.com/channel/UCT6k1jUhPL_d9GnCGNegi8A |
| 毕导THU                               | scienza     | B2–C1   | https://www.youtube.com/channel/UCKJvfb-6icHloy6MBpHg9aw |
| Chinese Cooking Demystified           | cucina      | A1–C1   | https://www.youtube.com/channel/UC54SLBnD5k5U3Q6N__UjbAw |
| 科技美学                              | tecnologia  | B2–C1   | https://www.youtube.com/channel/UCAC204niCVvtDRDFYSiK7Cg |
| 盗月社食遇记 DaoYueShe                | cucina      | B1–C1   | https://www.youtube.com/channel/UCP-3kpzMMSUek7EqStDWypA |
| SyS Mandarin                          | impara      | B1–C1   | https://www.youtube.com/channel/UCUjFsQAUUS1IFM7oyUXeB1g |
| 柴知道 ChaiKnows                      | scienza     | B2–C1   | https://www.youtube.com/channel/UCQtwvRQWnT5Buh9hpvNNryQ |
| 阿木爷爷 Grandpa Amu                  | cucina      | B1–C1   | https://www.youtube.com/channel/UClaEdLrmti779-tyovta8zw |
| 一画美食 One Foodie                   | cucina      | B1–B2   | https://www.youtube.com/channel/UC42yFsR28e17B5RTtHlQuEQ |
| 邓小微 XiaoV                          | viaggi      | B1–C1   | https://www.youtube.com/channel/UC_cqxOaw9GMHcn-hqKK8dIg |
| 绵羊料理 MianYang LiaoLi              | cucina      | B1–C1   | https://www.youtube.com/channel/UCiAuybSv94YrdXhrGECtAxQ |
| 曼食慢语 Amanda Tastes                | cucina      | B1–C1   | https://www.youtube.com/channel/UCmXkJ9ReY5hjvYPcnmBwing |
| Beautiful China 美丽的中国 4K         | documentari | A1–B1   | https://www.youtube.com/channel/UCzsJplmidmkyWuEAvzjh-oQ |
| Outlier Linguistics                   | impara      | A1–C1   | https://www.youtube.com/channel/UCGcewL4nAdWtH8JlSQ-6Y9Q |
| 意公子                                | storia      | B2–C1   | https://www.youtube.com/channel/UCLwXrQxfMXJN9J0leING0Xg |
| ElenaLin_青青                         | vita        | B1–C1   | https://www.youtube.com/channel/UCFjqAKR9UVS28ucTNuVTexA |
| 老高與小茉 Mr & Mrs Gao               | scienza     | B2–C1   | https://www.youtube.com/channel/UCMUnInmOkrWN4gof9KlhNmQ |
| 李子柒 Liziqi                         | vita        | B1–C1   | https://www.youtube.com/channel/UCoC47do520os_4DBMEFGg4A |

### Musica

| Fonte                           | Argomento | Livello | Pagina                                                   |
| ------------------------------- | --------- | ------- | -------------------------------------------------------- |
| 周杰倫 Jay Chou                 | musica    | B1–C1   | https://www.youtube.com/channel/UC8CU5nVhCQIdAGrFFp4loOQ |
| JJ Lin 林俊傑                   | musica    | B1–C1   | https://www.youtube.com/channel/UCd91HSXKhsIv8PIjNrDByHQ |
| GEM 鄧紫棋                      | musica    | B1–C1   | https://www.youtube.com/channel/UCsLWG2t7n9LFsvH0wR2rtpw |
| 告五人 Accusefive               | musica    | B1–C1   | https://www.youtube.com/channel/UCj0Dl_XdIoAKzyfbPEu9WMw |
| 孫燕姿 Stefanie Sun             | musica    | B1–C1   | https://www.youtube.com/channel/UCZtX_KMZ4RQ6lQ_e52zOyZA |
| 落日飛車 Sunset Rollercoaster   | musica    | B1–C1   | https://www.youtube.com/channel/UCI04acmi3bs74MB4vOXUcrQ |
| Eason Chan 陳奕迅               | musica    | B1–C1   | https://www.youtube.com/channel/UCnafe6M9Itwt08RFI51L6mw |
| MangoTV Music Channel           | musica    | B1–C1   | https://www.youtube.com/channel/UCwnDGKPgpRsJUjuSGhATAmg |
| Sony Music Taiwan 台灣索尼音樂  | musica    | B1–C1   | https://www.youtube.com/channel/UCFtUq0ml-coWmD70Pt_urRA |
| ZJSTV Music Channel             | musica    | B1–C1   | https://www.youtube.com/channel/UCp8cPvx_Od76EL66vvCnhRA |
| 相信音樂 B'in Music             | musica    | B1–C1   | https://www.youtube.com/channel/UC7ovu6a8ydIbDy0fAKmoZ9A |
| 薛之謙 Joker Xue                | musica    | B1–C1   | https://www.youtube.com/channel/UCrLF3ndpdxlHgtrjoDkK6lw |
| 滾石唱片 Rock Records           | musica    | B1–C1   | https://www.youtube.com/channel/UCPcF3KTqhD67ADkukx_OeDg |
| 華納音樂 Warner Music Taiwan    | musica    | B1–C1   | https://www.youtube.com/channel/UCStpPtoeQUYII1Jsbl0qf8A |
| 韋禮安 WeiBird                  | musica    | B1–C1   | https://www.youtube.com/channel/UCeNjr6aT_-wnwmybVTRfj0w |
| 9m88                            | musica    | B1–C1   | https://www.youtube.com/channel/UCo95y8CD2JpOR5eePxB1a7w |
| Universal Music Taiwan 環球音樂 | musica    | B1–C1   | https://www.youtube.com/channel/UCgQ8olRhkepJWlVF9IVmPGQ |
| 華研國際 HIM Music              | musica    | B1–C1   | https://www.youtube.com/channel/UCCsUQXwhDj4iVlhG4VCq6Kg |
| JOLIN 蔡依林                    | musica    | B1–C1   | https://www.youtube.com/channel/UCZxdOVXIBEnJUQkhZgeOTTg |
| 田馥甄 Hebe Tien                | musica    | B1–C1   | https://www.youtube.com/channel/UCWASjJ7q476ZgxT9oWBSclg |
| 新褲子 New Pants                | musica    | B1–C1   | https://www.youtube.com/channel/UC0tw0QXwluSD7Bh5oXQfXvw |

### Podcast

| Fonte                                            | Argomento  | Livello | Pagina                                          |
| ------------------------------------------------ | ---------- | ------- | ----------------------------------------------- |
| Chillchat (Learn Chinese and Chill)              | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1475774488 |
| Cozy Mandarin                                    | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1769194870 |
| Easy Mandarin News                               | notizie    | B1–B2   | https://podcasts.apple.com/podcast/id1819425599 |
| Fu-lan Speaking 自然台灣華語                     | impara     | B1–C1   | https://podcasts.apple.com/podcast/id1662262640 |
| Hacking Chinese Podcast                          | impara     | A1–C1   | https://podcasts.apple.com/podcast/id1536284827 |
| Lazy Chinese Podcast                             | impara     | A1–B1   | https://podcasts.apple.com/podcast/id1610476816 |
| Learn Mandarin in Mandarin with Huimin           | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1573869563 |
| Learn Taiwanese Mandarin                         | impara     | B1–C1   | https://podcasts.apple.com/podcast/id1502494666 |
| Learn Taiwanese Mandarin with Miss Lin (Podcast) | impara     | A1–B1   | https://podcasts.apple.com/podcast/id1568922727 |
| Learning Chinese through Stories                 | impara     | A1–C1   | https://podcasts.apple.com/podcast/id942258146  |
| Little Mandarin                                  | impara     | A1–B1   | https://podcasts.apple.com/podcast/id1752391032 |
| maayot: Learn Chinese with Beginner Stories      | impara     | A1–B1   | https://podcasts.apple.com/podcast/id1527047549 |
| Mandarin Blueprint Podcast                       | impara     | A1–B1   | https://podcasts.apple.com/podcast/id1450153938 |
| Mandarin Monkey Podcast                          | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1430708691 |
| Mandarin To Go: Daily Chinese Dialogues          | impara     | A1–A2   | https://podcasts.apple.com/podcast/id1886740987 |
| Mandy Mandarin Podcast                           | impara     | A1–B1   | https://podcasts.apple.com/podcast/id1844577427 |
| MaoMi Chinese                                    | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1548129463 |
| Moonlight Mandarin                               | impara     | A1–B1   | https://podcasts.apple.com/podcast/id1775069911 |
| Slow Chinese 慢速中文                            | impara     | A1–B1   | https://podcasts.apple.com/podcast/id1482243873 |
| Speak Chinese Like a Taiwanese Local             | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1690920176 |
| Takeaway Chinese                                 | impara     | A1–B1   | https://podcasts.apple.com/podcast/id1253344992 |
| TeaTime Chinese 茶歇中文                         | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1557463835 |
| Thinking in Chinese Podcast                      | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1888349923 |
| Trendy Chinese Podcast 舌尖上的中文播客          | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1866900816 |
| Yoyo Mo Slow Chinese                             | impara     | B1–C1   | https://podcasts.apple.com/podcast/id1464619134 |
| 五分钟中文 5 Minute Chinese                      | impara     | B1–C1   | https://podcasts.apple.com/podcast/id1589619035 |
| 大鹏说中文 Speak Chinese with Da Peng            | impara     | B1–C1   | https://podcasts.apple.com/podcast/id1490732024 |
| 每天成语 Chinese Idioms in Stories               | impara     | B1–B2   | https://podcasts.apple.com/podcast/id1827658300 |
| 瞎扯学中文 Convo Chinese                         | impara     | B1–C1   | https://podcasts.apple.com/podcast/id1565956246 |
| 聊聊东西 Talk to Me in Chinese                   | impara     | B1–C1   | https://podcasts.apple.com/podcast/id1521247617 |
| 還可中文 Haike Mandarin                          | impara     | B1–C1   | https://podcasts.apple.com/podcast/id1505176961 |
| 兒童世界報報 Broadcast 4 Kids                    | bambini    | A1–B1   | https://podcasts.apple.com/podcast/id1636822889 |
| 小故事屋 Little Story House                      | bambini    | A1–A2   | https://podcasts.apple.com/podcast/id1810136035 |
| The Real Story by 報導者                         | notizie    | B2–C1   | https://podcasts.apple.com/podcast/id1525816185 |
| 三五环                                           | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1475113228 |
| 不明白播客                                       | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1625856906 |
| 东腔西调                                         | storia     | B2–C1   | https://podcasts.apple.com/podcast/id1533768416 |
| 全球串連早安新聞 Morning Taiwan Glocal News      | notizie    | B2–C1   | https://podcasts.apple.com/podcast/id1618675067 |
| 凹凸电波                                         | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1455784513 |
| 半拿铁 / 商业沉浮录                              | storia     | B2–C1   | https://podcasts.apple.com/podcast/id1615939013 |
| 发发大王                                         | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1468249055 |
| 台灣通勤第一品牌                                 | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1510554676 |
| 吳淡如人生實用商學院                             | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1536242998 |
| 声东击西                                         | cultura    | B2–C1   | https://podcasts.apple.com/podcast/id1183662640 |
| 声动早咖啡                                       | notizie    | B2–C1   | https://podcasts.apple.com/podcast/id1573189055 |
| 大人的Small Talk                                 | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1452688611 |
| 大内密谈                                         | vita       | B2–C1   | https://podcasts.apple.com/podcast/id657765158  |
| 天才捕手FM                                       | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1503858543 |
| 展开讲讲                                         | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1470561691 |
| 強者我朋友 by 志祺七七                           | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1552655948 |
| 打个电话给你 One Call Away                       | vita       | B1–C1   | https://podcasts.apple.com/podcast/id1521651031 |
| 故事FM                                           | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1256399960 |
| 日谈公园                                         | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1166949390 |
| 机核游戏频道 Gcores                              | tecnologia | B2–C1   | https://podcasts.apple.com/podcast/id420660752  |
| 疲惫娇娃 CyberPink                               | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1613244624 |
| 百靈果 News                                      | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1106847606 |
| 看理想圆桌                                       | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1418358464 |
| 螺丝在拧紧                                       | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1555601768 |
| 贝望录                                           | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1492415440 |
| 迟早更新                                         | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1451277133 |
| 随机波动 StochasticVolatility                    | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1504681387 |
| 食日谈                                           | cucina     | B2–C1   | https://podcasts.apple.com/podcast/id1621249685 |
| 黑水公园                                         | vita       | B2–C1   | https://podcasts.apple.com/podcast/id1078007055 |

### Articoli

| Fonte                   | Argomento  | Livello | Pagina                                                                                         |
| ----------------------- | ---------- | ------- | ---------------------------------------------------------------------------------------------- |
| 少数派                  | tecnologia | B2–C1   | https://sspai.com/                                                                             |
| 阮一峰的网络日志        | tecnologia | B2–C1   | https://www.ruanyifeng.com/blog/                                                               |
| 维基百科 · 历史上的今天 | storia     | B1–C1   | https://zh.wikipedia.org/wiki/Wikipedia:%E5%8E%86%E5%8F%B2%E4%B8%8A%E7%9A%84%E4%BB%8A%E5%A4%A9 |
| 维基百科 · 典范条目     | cultura    | B2–C1   | https://zh.wikipedia.org/                                                                      |

## Fonti provate e tolte dalle novità

Rispondono, ma pubblicano titoli senza caratteri cinesi (di solito in inglese), oppure il feed è vuoto o rifiutato. Quelle utili restano come link nella Libreria.

- Du Chinese: https://www.youtube.com/feeds/videos.xml?channel_id=UCwZq7MvS8QpvbGfuh7Ifcbw
- Xiaogua Chinese: https://www.youtube.com/feeds/videos.xml?channel_id=UCc-YIMz_tv1K_FKE4noY_Cw
- Chinese Zero to Hero: https://www.youtube.com/feeds/videos.xml?channel_id=UCQ3IlLg5VGeydxtswBoyt6A
- Chinese with Jessie: https://www.youtube.com/feeds/videos.xml?channel_id=UCI_EXjUIOC1caoKECKrOT7Q
- Tingting Comprehensible Chinese: https://www.youtube.com/feeds/videos.xml?channel_id=UCsl1lX__xQ2IGf8c9r6xH8A
- Lazy Chinese: https://www.youtube.com/feeds/videos.xml?channel_id=UCjSFDgRCzh_1ZPhxChVgK7Q
- Easy Mandarin: https://www.youtube.com/feeds/videos.xml?channel_id=UCw837dYLZNGdhk5G5zjySIg
- Blondie in China: https://www.youtube.com/feeds/videos.xml?channel_id=UCISrVZmDM4x-Rq9mmNUw7Zw
- Mandarin Corner: https://www.youtube.com/feeds/videos.xml?channel_id=UC2fAiRQHRQT9aj9P_ijYeow
- BlaBla Chinese: https://www.youtube.com/feeds/videos.xml?channel_id=UC9cxiLPlL29mxFHgQegTlPQ
- Canto to Mando: https://www.youtube.com/feeds/videos.xml?channel_id=UCR89oo3MbaDC0yrr6LJZgzA
- ChinesePod: https://www.youtube.com/feeds/videos.xml?channel_id=UCRY8eBLd9tPFw5-JY7S7O8Q
- Hacking Chinese: https://www.youtube.com/feeds/videos.xml?channel_id=UCvBmje-WnV2so3SG7F-axHw
- Mandarin Blueprint: https://www.youtube.com/feeds/videos.xml?channel_id=UCc5ueW8aqO73Q6MevB8L5PA
- Mandarin Monkey: https://www.youtube.com/feeds/videos.xml?channel_id=UC74G8nF0GZncPg_vv8cSXkQ
- Unconventional Chinese: https://www.youtube.com/feeds/videos.xml?channel_id=UCxqLWT3swHvP9_4bv7Qssxw
- Will Hart 何威: https://www.youtube.com/feeds/videos.xml?channel_id=UC7LmgMa8XhIusF7RI7YI_KQ
- TaiwanPlus News: https://www.youtube.com/feeds/videos.xml?channel_id=UCCJBSLNtozkO-NqjpPZujiQ
- 這群人 TGOP: https://www.youtube.com/feeds/videos.xml?channel_id=UC6FcYHEm7SO1jpu5TKjNXEA
- Everyday Chinese: https://www.youtube.com/feeds/videos.xml?channel_id=UCSXriUqkzZmAQklQ0N9XFVw
- Crazie Laoshi: https://www.youtube.com/feeds/videos.xml?channel_id=UCpsy7Un_RbnwPOcPhUMUt4g
- Mandarin Companion: https://www.youtube.com/feeds/videos.xml?channel_id=UCEMjz6grJabXyE_bBv-TuGw
- Chinese with LTL: https://www.youtube.com/feeds/videos.xml?channel_id=UC-phspvnr3ohyDieHzjWfvQ
- Mandarin Corner (Main): https://www.youtube.com/feeds/videos.xml?channel_id=UC3B-DH5W60TfVs1AKw_P1kw
- That's Mandarin: https://www.youtube.com/feeds/videos.xml?channel_id=UCFCnsesKQqyQEeuoeRso7gg
- ChineseClass101 Podcast: https://www.chineseclass101.com/wp-feed-audio-video.php
- ChinesePod - Beginner: https://anchor.fm/s/109bf914/podcast/rss
- ChinesePod - Intermediate: https://anchor.fm/s/317bc3a8/podcast/rss
- Dashu Mandarin Podcast: https://anchor.fm/s/88ca316c/podcast/rss
- I'm Learning Mandarin: https://anchor.fm/s/647cc43c/podcast/rss
- Melnyks Chinese: https://www.melnyks.com/feed/podcast/
- You Can Learn Chinese: https://anchor.fm/s/f047cea8/podcast/rss
- 不合时宜 TheWeirdo: https://feed.xyzfm.space/ww7cqnybekty
- 井户端会议: https://feed.xyzfm.space/68acw4ke4frl
- 忽左忽右: https://feed.xyzfm.space/cv4bkgpuglwp
- 知行小酒馆: https://feed.xyzfm.space/j8yp8gxkmgqr
- Mandarin Bean: https://mandarinbean.com/feed/

Wikipedia in cinese risponde a volte «troppe richieste» (429) dal computer di raccolta: resta tra le fonti, si riprova a ogni giro.

## Solo link, per rispetto delle condizioni

The Chairman's Bao, Du Chinese e gli altri servizi in parte a pagamento, 故事365, 古诗文网, 鲁迅全集, Project Gutenberg, ctext, i musei e il resto dell'elenco di chinese-immersion-library sono nella Libreria come collegamenti, senza copiarne i testi.
