import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import type { CallbackDataParams } from 'echarts/types/dist/shared';
import type { RegressionResultItem } from '@shared/api.interface';

interface RegressionCompareChartProps {
  results: RegressionResultItem[];
}

const RegressionCompareChart = ({ results }: RegressionCompareChartProps) => {
  const labels: string[] = results.map(
    (r: RegressionResultItem) =>
      `${r.windowStart.slice(5)}~${r.windowEnd.slice(5)}`,
  );
  const seriesData = results.map((r: RegressionResultItem) => ({
    value: r.totalReturnPct,
    itemStyle: {
      color: r.totalReturnPct >= 0 ? '#1f9d63' : '#d13b3b',
      borderRadius: r.totalReturnPct >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4],
    },
  }));

  const option: EChartsOption = {
    tooltip: { trigger: 'axis' },
    legend: { type: 'scroll', bottom: 0, data: ['区间收益率'] },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '25%',
      top: '12%',
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      boundaryGap: true,
      data: labels,
      axisLabel: { rotate: 30 },
    },
    yAxis: { type: 'value', name: '%' },
    series: [
      {
        name: '区间收益率',
        type: 'bar',
        barMaxWidth: 36,
        data: seriesData,
        label: {
          show: true,
          position: 'top',
          formatter: (p: CallbackDataParams) => `${Number(p.value).toFixed(2)}%`,
        },
      },
    ],
  };

  return <ReactECharts option={option} theme="ud" className="h-[320px] w-full" />;
};

export default RegressionCompareChart;
