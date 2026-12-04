# FroCache

フロカン東京2026のOPFS実演デモです。Three.js＋Unified Asset Loader、Unity WebGL、Unity AssetBundleをブラウザ内で変換する方式を比較することができます。

- [Webデモ](https://frocache.akaaku.net/)
- [Android・iOSのリリース](https://github.com/AkaakuHub/FroCache/releases)

## Webを起動する

Bun 1.3.14、Blender 4.0.2、FFmpegを用意します。

```sh
bun install --frozen-lockfile
bun run assets
bun run build
bun run start
```

[http://127.0.0.1:4100/](http://127.0.0.1:4100/)でThree.js＋UALを実行します。Unity変換版にはUnity 6.0.85f1のAndroid・iOS Build Supportを追加し、`UNITY_EDITOR`を設定して`bun run assets:bundles`を先に実行します。Unity WebGL版にはWeb Build Supportを追加し、`FroCache.ComparisonBuild.BuildWeb`でビルドしたディレクトリを`FROCACHE_UNITY_BUILD_DIR`に指定します。

## Android・iOSをビルドする

Unity 6.0.85f1と対象プラットフォームのBuild Supportをインストールし、`UNITY_EDITOR`にEditorの絶対パスを設定します。iOSのコンパイルにはMacとXcodeを使用します。

```sh
bun run assets:unity-shader
"$UNITY_EDITOR" -batchmode -nographics -quit -projectPath "$PWD/unity" \
  -buildTarget Android -executeMethod FroCache.ComparisonBuild.BuildAndroid -logFile -
"$UNITY_EDITOR" -batchmode -nographics -quit -projectPath "$PWD/unity" \
  -buildTarget iOS -executeMethod FroCache.ComparisonBuild.BuildIOS -logFile -
xcodebuild -project unity-build/iOS/Unity-iPhone.xcodeproj -scheme Unity-iPhone \
  -configuration Release -destination 'generic/platform=iOS' \
  -derivedDataPath unity-build/iOS-derived CODE_SIGNING_ALLOWED=NO build
```

Androidの出力は`unity-build/Android/FroCache.apk`です。iOSの最小バージョンは15.0です。リリースの未署名IPAを実機へインストールするには、対象端末で有効な署名とプロビジョニングが必要です。

GitHub ActionsのWeb検査は`main`へのプッシュで実行します。`Mobile builds`は手動で実行し、認証済みのUnityでAPKとXcodeプロジェクトをビルドします。XcodeプロジェクトはmacOSランナーでコンパイルし、未署名IPAを作成します。Unityアカウントと同じライセンスをGitHub Actionsの`UNITY_LICENSE`、`UNITY_EMAIL`、`UNITY_PASSWORD`に登録します。[GameCIの認証手順](https://game.ci/docs/github/activation/)

## 素材

SDこはくちゃんズのモデル・モーション・画像およびシェーダーには、素材ごとのライセンスが適用されます。© Unity Technologies Japan/UCL。[ユニティちゃんライセンス3.0の一式](licenses/unity-chan/)・[公式配布元](https://unity3d.jp/unity-chan_contents/)

フォントのライセンスは素材とともに収録しています。
