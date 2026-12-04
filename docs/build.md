# 開発環境とビルド

## Webを起動する

Bun 1.3.14、Blender 4.0.2、FFmpegを用意します。

```sh
bun install --frozen-lockfile
bun run assets
bun run build
bun run start
```

[http://127.0.0.1:4100/](http://127.0.0.1:4100/)でThree.js＋Unified Asset Loader（UAL）を実行します。Unity変換版にはUnity 6.0.85f1のAndroid・iOS Build Supportを追加し、`UNITY_EDITOR`を設定して`bun run assets:bundles`を先に実行します。Unity WebGL版にはWeb Build Supportを追加し、`FroCache.ComparisonBuild.BuildWeb`でビルドしたディレクトリを`FROCACHE_UNITY_BUILD_DIR`に指定します。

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

Androidの出力は`unity-build/Android/FroCache.apk`です。iOSの最小バージョンは15.0です。

### GitHub Actionsでビルドする

公開リポジトリの`Mobile builds`は、GitHub提供のUbuntuでAndroidを、macOSでiOSをビルドします。Unity Editorの無人認証に対応したシリアルをリポジトリのActionsシークレット`UNITY_LICENSE_SERIAL`に登録します。Unity Personalのアカウント認証はブラウザーでのサインインが必要です。[Unity CLIの無人認証](https://github.com/Unity-Technologies/skills/blob/main/skills/unity-cli/references/auth-license-cloud.md#headless--fleet-license-activation)

`main`にUnityプロジェクトの変更をプッシュすると実行されます。Actionsの`Run workflow`から手動でも実行することができます。各ジョブの成果物にAPKまたは未署名IPAと`SHA256SUMS`が入ります。

## 素材

SDこはくちゃんズのモデル、モーション、画像、シェーダーには素材ごとのライセンスが適用されます。フォントのライセンスは素材とともに収録しています。[ユニティちゃんライセンス3.0](../licenses/unity-chan/)・[公式配布元](https://unity3d.jp/unity-chan_contents/)
